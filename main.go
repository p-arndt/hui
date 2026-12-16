package main

import (
	"embed"
	"log"
	"runtime"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"

	"github.com/p-arndt/hop/pkg/store"
	"hui/services"
)

//go:embed all:frontend/dist
var assets embed.FS

func main() {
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
	keybindings, err := services.NewKeybindingsService()
	if err != nil {
		log.Fatal(err)
	}
	settings, err := services.NewSettingsService()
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
			application.NewService(settings),
			application.NewService(windows),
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
