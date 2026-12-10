package main

import (
	"embed"
	"log"

	"github.com/wailsapp/wails/v3/pkg/application"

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

	app := application.New(application.Options{
		Name:        "hui",
		Description: "hop, with a window",
		Services: []application.Service{
			application.NewService(services.NewHostService(st)),
			application.NewService(sessions),
			application.NewService(updates),
		},
		Assets: application.AssetOptions{
			Handler: application.AssetFileServerFS(assets),
		},
		Mac: application.MacOptions{
			ApplicationShouldTerminateAfterLastWindowClosed: true,
		},
	})

	app.Window.NewWithOptions(application.WebviewWindowOptions{
		Title:     "hui",
		Width:     1360,
		Height:    860,
		MinWidth:  760,
		MinHeight: 480,
		// Our own title bar (frontend TopBar): drag regions via --wails-draggable, window
		// buttons via the runtime. Windows keeps its shadow and rounded corners.
		Frameless: true,
		Mac: application.MacWindow{
			InvisibleTitleBarHeight: 44,
			Backdrop:                application.MacBackdropTranslucent,
			TitleBar:                application.MacTitleBarHiddenInset,
		},
		// Graphite, the Console dark chrome colour, so nothing flashes white on start.
		BackgroundColour: application.NewRGB(17, 19, 23),
		URL:              "/",
	})

	if err := app.Run(); err != nil {
		log.Fatal(err)
	}
}
