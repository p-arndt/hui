package main

import (
	"embed"
	"log"
	"os"
	"runtime"
	"sync"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
	"github.com/wailsapp/wails/v3/pkg/services/notifications"

	"github.com/p-arndt/hop/pkg/store"
	"hui/internal/mcpbridge"
	"hui/services"
)

//go:embed all:frontend/dist
var assets embed.FS

func main() {
	// `hui mcp` is the MCP client's end of the agent interface: it only pipes stdio to the
	// running app, so it runs before anything else is opened.
	if len(os.Args) > 1 && os.Args[1] == "mcp" {
		os.Exit(mcpbridge.Run(os.Stdin, os.Stdout, os.Stderr))
	}

	st, err := store.Open()
	if err != nil {
		log.Fatal(err)
	}
	defer st.Close()

	sessions := services.NewSessionService(st)
	updates, err := services.NewUpdateService()
	if err != nil {
		log.Fatal(err)
	}
	windows := services.NewWindowService()
	notifier := notifications.New()
	agent, err := services.NewAgentService(sessions)
	if err != nil {
		log.Fatal(err)
	}
	keybindings, err := services.NewKeybindingsService()
	if err != nil {
		log.Fatal(err)
	}

	app := application.New(application.Options{
		Name:        "hui",
		Description: "hop, with a window",
		Services: []application.Service{
			application.NewService(services.NewHostService(st)),
			application.NewService(sessions),
			application.NewService(updates),
			application.NewService(keybindings),
			application.NewService(windows),
			application.NewService(agent),
			application.NewService(notifier),
		},
		Assets: application.AssetOptions{
			Handler: application.AssetFileServerFS(assets),
		},
		Mac: application.MacOptions{
			ApplicationShouldTerminateAfterLastWindowClosed: true,
		},
	})

	window := app.Window.NewWithOptions(application.WebviewWindowOptions{
		Title:     "hui",
		Width:     1360,
		Height:    860,
		MinWidth:  760,
		MinHeight: 480,
		// Our own title bar (frontend TopBar): drag regions via --wails-draggable, window
		// buttons via the runtime. Windows keeps its shadow and rounded corners. On macOS
		// a frameless window hides the traffic lights; the hidden-inset title bar below
		// already gives the full-height content with the native buttons on top.
		Frameless: runtime.GOOS != "darwin",
		Mac: application.MacWindow{
			InvisibleTitleBarHeight: 44,
			Backdrop:                application.MacBackdropTranslucent,
			TitleBar:                application.MacTitleBarHiddenInset,
		},
		// Windows: always translucent with Acrylic behind the webview, so the "Desktop"
		// background can switch on without a restart. Every other background paints the
		// window opaque in CSS. Only on Windows: on Linux a non-solid type changes the visual.
		BackgroundType: windowsBackground(),
		Windows: application.WindowsWindow{
			BackdropType: application.Acrylic,
		},
		// Graphite, the Console dark chrome colour, so nothing flashes white on start.
		BackgroundColour: application.NewRGB(17, 19, 23),
		URL:              "/",
		// Files dragged from the OS are delivered to the frontend, which asks what to do.
		EnableFileDrop: true,
	})

	services.AttachWindow(windows, window)
	attachAgentNotifier(agent, notifier, window)

	// Only drops onto an element with data-drop-alias and data-drop-dir are forwarded; the
	// frontend then decides about conflicts and calls UploadPaths itself.
	window.OnWindowEvent(events.Common.WindowFilesDropped, func(e *application.WindowEvent) {
		target := e.Context().DropTargetDetails()
		paths := e.Context().DroppedFiles()
		if target == nil || len(paths) == 0 {
			return
		}
		alias, dir := target.Attributes["data-drop-alias"], target.Attributes["data-drop-dir"]
		if alias == "" || dir == "" {
			return
		}
		app.Event.Emit(services.EventFilesDropped, services.FilesDropped{Alias: alias, Dir: dir, Paths: paths})
	})

	if err := app.Run(); err != nil {
		log.Fatal(err)
	}
}

// windowsBackground is translucent on Windows (see the window options) and solid elsewhere.
func windowsBackground() application.BackgroundType {
	if runtime.GOOS == "windows" {
		return application.BackgroundTypeTranslucent
	}
	return application.BackgroundTypeSolid
}

// attachAgentNotifier makes agent requests noticeable while hui is not in front (APPR-08): an
// OS notification plus a flashing taskbar button. The notification can answer the request
// (services.ToastPlan says when "Allow" is offered); clicking it elsewhere brings hui up.
// Focusing the window stops the flashing; a settled request takes its notification away.
func attachAgentNotifier(agent *services.AgentService, n *notifications.NotificationService, w *application.WebviewWindow) {
	const (
		catAllow   = "hui-agent-allow"   // Allow · Decline
		catDecline = "hui-agent-decline" // Decline · Open hui
	)
	var once sync.Once
	register := func() {
		// After the service has started: its startup replaces the categories with the saved ones.
		_ = n.RegisterNotificationCategory(notifications.NotificationCategory{ID: catAllow, Actions: []notifications.NotificationAction{
			{ID: "allow", Title: "Allow"}, {ID: "decline", Title: "Decline"},
		}})
		_ = n.RegisterNotificationCategory(notifications.NotificationCategory{ID: catDecline, Actions: []notifications.NotificationAction{
			{ID: "decline", Title: "Decline"}, {ID: "open", Title: "Open hui"},
		}})
	}
	show := func() {
		application.InvokeAsync(func() {
			w.Show()
			w.UnMinimise()
			w.Focus()
		})
	}

	services.SetAgentNotifier(agent,
		func(req services.AgentRequest, t services.ToastPlan) {
			if w.IsFocused() {
				return
			}
			once.Do(register)
			w.Flash(true)
			cat := catDecline
			if t.CanAllow {
				cat = catAllow
			}
			err := n.SendNotificationWithActions(notifications.NotificationOptions{
				ID: req.ID, Title: t.Title, Body: t.Body, CategoryID: cat,
				Data: map[string]any{"nonce": t.Nonce},
			})
			if err != nil {
				log.Printf("agent: notification: %v", err)
			}
		},
		func(id string) { _ = n.RemoveNotification(id) },
	)
	n.OnNotificationResponse(func(r notifications.NotificationResult) {
		if r.Error != nil {
			return
		}
		nonce, _ := r.Response.UserInfo["nonce"].(string)
		switch r.Response.ActionIdentifier {
		case "allow", "decline":
			if err := services.AnswerFromNotification(agent, r.Response.ID, nonce, r.Response.ActionIdentifier == "allow"); err != nil {
				log.Printf("agent: notification answer: %v", err)
				show() // could not answer here: let the user do it in hui
			}
		default: // "open" or a click on the notification itself
			show()
		}
	})
	w.OnWindowEvent(events.Common.WindowFocus, func(*application.WindowEvent) { w.Flash(false) })
}
