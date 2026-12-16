# Security- und Architekturreview für hui MCP

Stand 16.12.2026 · Basis `7065879` plus lokaler, uncommitteter MCP-Spike · Windows

**Empfehlung: noch keine Freigabe für produktive SSH-Zugänge.** Der wichtigste Punkt ist der Umfang von `read`. Ein zugelassener Client kann auf bereits verbundenen Hosts selbständig Dateien und Logs lesen. Wer nur Auslastung und Speicherplatz freigeben wollte, gibt damit wesentlich mehr Daten frei. Danach kommen die Bindung der Rechte an das richtige Ziel und der verlässliche Abbruch.

Der Bericht bewertet den vorliegenden Code und den geplanten Ausbau getrennt. „Hoch“ bedeutet hier, dass eine zugesagte Grenze für Zugriff, Vertraulichkeit oder Widerruf betroffen ist. Die Bewertungen sind eine Priorisierung für hui. Es wurden keine Angriffe auf reale Systeme durchgeführt.

## Was heute funktioniert

Der Weg führt von [hui mcp](internal/mcpbridge/bridge.go) über einen lokalen Unix-Socket zum [AgentService](services/agent.go). Jede Verbindung bekommt eine MCP-Session. Die [Tool-Handler](services/agent_tools.go) warten auf die Clientfreigabe, ermitteln die Hoststufe und nutzen die SSH-Verbindungen des Nutzers. Wails verbindet das Backend mit Karten, Einstellungen, Aktivität und Statusleiste.

- Ohne Konfiguration ist MCP aus. Der Transport öffnet keinen TCP-Port. Unbekannte und ausgeschaltete Hosts bekommen dieselbe Antwort.
- Freie Befehle erfordern aktuell auch bei `trusted` eine Einzelentscheidung. Verbindungsfreigabe und Befehlsfreigabe sind getrennt. Unbekannte Hostschlüssel werden nicht automatisch akzeptiert.
- Die festen Tools begrenzen Zahlen und prüfen Namen. Dateipfade werden für die Shell quotiert. Die Ausführung hat standardmäßig kein PTY und keine interaktive Eingabe.
- Die Karten zeigen den Befehl ungekürzt, markieren viele unsichtbare Zeichen und behandeln Tastenkürzel lokal. Das Backend entscheidet eine Anfrage nur einmal. Benachrichtigungen haben eine zusätzliche einmalige Nonce.
- Der Kill-Switch ist über Statusleiste, Palette, Einstellungen und standardmäßig `Ctrl+Alt+Shift+K` erreichbar. Diese Wege sollten erhalten bleiben.

## Vertrauensgrenzen

| Beteiligter | Was hui voraussetzen darf | Was hui selbst durchsetzen muss |
|---|---|---|
| Lokaler MCP-Client | Er kann mit dem Socket kommunizieren. | Sein Name und seine Begründung sind Selbstauskünfte. Eine Freigabe gilt nur für die konkrete Verbindung. |
| Modell und Anbieter | Der Client bekommt die zurückgegebenen Daten. | Vor der Rückgabe entscheiden, welche Daten den Rechner verlassen dürfen. hui kann die weitere Nutzung durch den Client nicht kontrollieren. |
| SSH-Ziel | Die bestehende Hostschlüsselprüfung authentifiziert die Gegenstelle. | Logs, Dateinamen und Ausgaben als fremde Daten behandeln. Die Gegenstelle kann irreführende Inhalte liefern. |
| UI und Betriebssystem | Die App zeigt Entscheidungen an. | Das Go-Backend prüft Gültigkeit und Ziel. Systemmeldungen dürfen keine vollständige, private Anzeige voraussetzen. |
| hop und Hostdatei | Beide Anwendungen können dieselben Hosts ändern. | Eine alte Entscheidung darf nicht stillschweigend für ein anderes Ziel gelten. |

Ein vollständig kompromittiertes Benutzerkonto liegt außerhalb dieser Schutzgrenze. Ein gewöhnlicher lokaler Prozess und ein zugelassener, durch fremde Inhalte fehlgeleiteter Agent gehören ins Bedrohungsmodell.

## Befunde mit hoher Priorität

### 1. Leserechte und Schutz von Zugangsdaten passen nicht zusammen

**Beleg** · [Toolauswahl](services/agent_tools.go#L96), [Prozessliste und Pfadmuster](services/agent_params.go#L96), [UI-Beschreibung](frontend/src/lib/state/agent.svelte.ts#L17), [MCP-11 und MCP-30](.spike-spec/features/mcp.md).

Die Stufe `read` bündelt Systemmetriken, Verzeichnislisten, Logs und Dateiinhalte. Die Musterprüfung greift bei `read_file` und `tail_file`. Selbst erkannte sensible Dateien können nach Bestätigung zurückgegeben werden. Logs durchlaufen diese Prüfung gar nicht. Der Fallback der Prozessliste wechselt von ausgewählten Spalten zu `ps aux` und kann vollständige Argumente enthalten. Das Versprechen, niemals Passwörter oder Schlüssel an einen Agenten zu geben, ist so nicht haltbar.

**Vorschlag für v1** · Automatisch nur ausgewählte Diagnosewerte liefern. Bei fehlender Unterstützung einer sicheren Spaltenauswahl die Prozessliste als nicht verfügbar melden. Logs und Dateiinhalte getrennt freigeben, zunächst pro Abruf. In der Karte den Datenumfang und den empfangenden Client zeigen. Anmeldedaten aus hui und private Schlüssel grundsätzlich von der Ausgabe ausschließen. Eigene sensible Muster dürfen den Schutz nur erweitern.

Die Spezifikation muss zwischen von hui verwalteten Anmeldedaten und beliebigem Remote-Inhalt unterscheiden. Für freie Befehle und Rohlogs kann hui Geheimnisfreiheit nicht garantieren. Wenn diese Garantie zwingend ist, müssen die entsprechenden Ausgaben entfallen. Ein zusätzlicher Filter allein reicht dafür nicht.

### 2. Rechte hängen an Namen, Freigaben nicht an einer konkreten Sitzung

**Beleg** · [effectiveLevel](services/agent_settings.go#L141), [Save und Delete](services/hosts.go#L34), [callOnHost](services/agent_tools.go#L198), [runCommand](services/agent_tools.go#L418).

Host- und Ordnerrechte stehen separat in `agent.json`, indiziert nach Alias bzw. Ordnername. Umbenennen und Löschen im Hostservice pflegen diese Zuordnung nicht mit. Bei erneuter Verwendung eines Namens kann eine alte Freigabe weitergelten. Auch eine explizite Sperre kann nach Umbenennung verloren gehen und der Ordnerwert greifen. Änderungen über hop müssen ebenfalls berücksichtigt werden.

Die Stufe wird pro Aufruf neu gelesen, wie ROLE-12 fordert. Zwischen Prüfung und tatsächlicher Ausführung können jedoch mehrere Dialoge und ein Verbindungswechsel liegen. Die spätere Ausführung sucht wieder über den Alias. Eine offene Entscheidung enthält keine überprüfte Bindung an die ursprüngliche SSH-Sitzung.

**Vorschlag** · Hostrechte gemäß ROLE-04 im gemeinsamen Store verwalten. Die vorhandene Host-ID erst nach Prüfung ihrer Stabilität über Löschen, Import und Neuanlage verwenden. Bei Änderungen von Ziel, Port, Benutzer oder Verbindungsweg erneut bestätigen. Ordneränderungen mit einer Vorschau der tatsächlich erweiterten Rechte versehen. Bestehende Aliasrechte bei der Migration nur nach eindeutiger Zuordnung übernehmen, sonst auf `off` setzen und anzeigen.

Pro Anfrage Client-ID, Hostidentität, aktuelle Verbindungsgeneration, Berechtigungsstand und genaue Aktion festhalten. Nach jedem Warten und unmittelbar beim Start über dieselbe Sitzung prüfen. Bei Abweichung die Anfrage verwerfen. Ein Reconnect braucht eine neue Entscheidung. Diese Regel ist bewusst strenger als ROLE-12.

### 3. Der Kill-Switch beendet nicht jede begonnene Arbeit

**Beleg** · [teardown](services/agent.go#L283), [ensureConnected](services/agent_tools.go#L323), [SSH und SFTP](services/agent_exec.go#L77), [SessionService](services/session.go#L113).

Das Trennen beendet die MCP-Verbindung und signalisiert Abbruch. Beim Verbindungsaufbau endet jedoch nur das Warten auf die Goroutine. Der eigentliche Connect kann weiterlaufen und einen Login-Dialog oder eine Verbindung hinterlassen. Der SFTP-Leser bekommt keinen Context. Beim SSH-Befehl startet die Zeitbegrenzung erst nach Eröffnung des Kanals. Ein gesendetes Signal und ein geschlossener Kanal bestätigen außerdem kein Ende aller entfernten Prozesse.

**Vorschlag** · Beim Ausschalten zuerst neue Arbeit sperren, dann offene Entscheidungen entwerten und alle registrierten Agentenvorgänge abbrechen. Den Context bis zum Verbindungsaufbau, zur Authentifizierung, zum Kanal und zum Dateileser weiterreichen. Eigene Ressourcen pro Vorgang schließen. Eine gemeinsam genutzte Nutzersitzung muss erhalten bleiben. Wo hop dafür Funktionen fehlen, gehören sie in `../hop/pkg`.

Die UI sollte zwischen „keine neuen Aufträge“, „lokal abgebrochen“ und „Remote-Ende unbestätigt“ unterscheiden. Das Gleiche gilt für die Timeout-Meldung in `execResult.format`. Ein bereits ausgeführter Befehl lässt sich durch Kill nicht zurücknehmen.

### 4. Pfadprüfung und Zugriff sind getrennt

**Beleg** · [resolveForRead](services/agent_tools.go#L436), [agentResolve und agentReadFile](services/agent_exec.go#L177), [cmdTail](services/agent_params.go), `../hop/pkg/sftpx/ops.go` in `Stat` und `Open`.

Die Shell löst den Pfad auf. Danach folgen gegebenenfalls eine Freigabe und ein neuer Zugriff über SFTP oder `tail`. Die Prüfung bezieht sich auf einen Namen zu einem früheren Zeitpunkt. Shell und SFTP können unterschiedliche Dateisichten haben. Die reguläre Datei wird vor dem Öffnen geprüft. Am geöffneten Handle schließt hop derzeit Verzeichnisse aus. Für `tail_file` fehlen die entsprechenden Typ- und Textprüfungen.

**Vorschlag** · Beide Lesetools auf dieselbe begrenzte Dateischnittstelle in hop stellen. Dateityp und Größe am geöffneten Handle prüfen, Byte- und Zeitlimit auch beim Lesen erzwingen. Für automatische Zugriffe nur explizit freigegebene Bereiche zulassen, deren Begrenzung der Server zuverlässig durchsetzt. Wenn das mit der Gegenstelle nicht möglich ist, automatische Dateizugriffe deaktivieren. Erneutes Auflösen allein beseitigt das Zeitfenster nicht.

## Weitere Befunde und konkrete Änderungen

| Priorität | Beobachtung | Änderung |
|---|---|---|
| Hoch | [planToast](services/agent_notify.go#L91) erlaubt Bestätigung anhand von ASCII und maximal 120 Bytes pro Feld. Das belegt keine vollständige Darstellung von kombiniertem Titel und Inhalt. Die Begründung fehlt. Befehle und Pfade gehen an das Betriebssystem. | Systemmeldung auf „Anfrage in hui“ sowie Öffnen und Ablehnen beschränken. Freigabe in der App. Die Nonce schützt die Zuordnung, nicht die Lesbarkeit. Tatsächliche Kürzung und Sperrbildschirm wurden nicht live geprüft. |
| Hoch | [updateConfig](services/agent_settings.go#L84) ändert den Speicher vor dem Schreiben und gibt den Lock vor dem Dateitausch frei. Parallele Speicherungen können in anderer Reihenfolge enden. [SetEnabled und Kill](services/agent.go#L144) ändern Listener und Konfiguration getrennt. | Zustandswechsel und persistente Schreibvorgänge serialisieren. Erst nach erfolgreichem Speichern aktivieren. Bei Abschaltfehler lokal aus bleiben und vor möglicher Reaktivierung beim Neustart warnen. Ungültiges JSON inklusive Typfehlern vollständig verwerfen. |
| Mittel | [Listener](services/agent_server.go#L58) ignoriert Fehler beim Setzen der Unix-Rechte und verlässt sich unter Windows auf den Profilordner. Ein fehlgeschlagener Dial ist der einzige Test vor dem Entfernen des vorhandenen Pfads. | Privates Verzeichnis und Eigentümer bzw. ACL prüfen. Bei unklaren Rechten geschlossen bleiben. Fremde Dateitypen erhalten. Einzelinstanz und verwaiste Sockets getrennt behandeln. |
| Mittel | [MCP-Initialisierung](services/agent_server.go#L220) registriert die Tools vor der Zustimmung. Die Schranke sitzt im Aufruf. [TestDeclinedClientGetsNoTools](services/agent_test.go#L345) prüft nur einen Aufruf, keine Toolliste. | MCP-06 auch für die Katalogabfrage prüfen. Bis zur Freigabe keine Tools anbieten. Es gibt hier keinen Nachweis eines Hostdatenzugriffs vor Freigabe. |
| Mittel | [Anfragen](services/agent_requests.go) sind auf fünf pro Client begrenzt. Es fehlen globale Grenzen für Verbindungen, wartende Initialisierungen und parallele automatische Tools. Der Timer startet erst nach dem Versand der Events. | Frist im Backend beim Entscheiden unter Lock prüfen. Initialisierung begrenzen, globale und hostspezifische Parallelität deckeln. Eingabegrößen vor UI, Log und Ausführung begrenzen. Überlast sichtbar ablehnen. |
| Mittel | [Aktivität](services/agent_activity.go) entfernt die Ausgabezusammenfassung vor dem Schreiben. [Detail und Fehler](services/agent_tools.go#L218) bleiben erhalten, auch bei abgelehnten Befehlen. In der UI erscheint teils die erste Ausgabezeile. | Standardmäßig nur Metadaten und typisierte Fehler speichern. Keine rohen Argumente oder Ausgabezeilen in dauerhaften Logs oder Meldungen. AUD-01 entsprechend anpassen. Freigabeentscheidung und Ausführungsergebnis getrennt erfassen. |
| Mittel | [UI-Store](frontend/src/lib/state/agent.svelte.ts) kombiniert asynchrone Snapshots und Events ohne Versionsvergleich. Eine alte Antwort kann eine erledigte Karte wieder einfügen. Ladefehler bleiben teils in der Konsole. | Zustand mit fortlaufender Revision liefern. Bei Lücken neu laden. Listenerstatus getrennt vom gespeicherten Wunsch anzeigen. Bei unbekanntem Status den Kill-Switch erreichbar halten. |

## Wie ich das Feature schneiden würde

1. **Erste Version** mit `off`, eingeschränkter Diagnose und `ask`. Beim Zulassen eines Clients die erreichbaren Hosts und Datenarten anzeigen. Den gemeldeten Clientnamen als ungeprüft kennzeichnen. Optional kann der Nutzer die Sitzung auf eine Teilmenge seiner Hosts begrenzen. Ein Client darf niemals mehr als die aktuelle Hostregel erhalten.
2. **Eine zentrale Entscheidung pro Aktion** im Go-Service. Jedes Tool deklariert Mindeststufe, Datenart, nötige Zustimmung und Limits. Fehlende Zuordnung bedeutet Ablehnung. Der Handler erhält nach der Prüfung eine gebundene Sitzung. Die UI beantwortet ausschließlich eine offene ID. Die vorhandenen Karten und das einmalige `settle` bleiben die Basis.
3. **Ausgaben als fremde Daten** mit Herkunft, Tool, Umfang und Kürzungsstatus kennzeichnen. Die vorhandenen MCP-Instructions sind sinnvoll. Sie können das Verhalten eines Modells nicht erzwingen. Folgeaktionen aus Logs oder Dateien durchlaufen alle Prüfungen erneut. In der Karte Agentenbegründung visuell von der auszuführenden Aktion trennen. Unicode-Steuer- und Formatzeichen konsistent sichtbar machen, lange Aktionen mit sichtbarem Überlaufhinweis versehen.
4. **Späterer Ausbau** erst nach separater Entscheidung über die folgenden geplanten Funktionen. Sie sind im geprüften Spike nicht als vollständige Tools bzw. Freigabemodi umgesetzt.

| Geplant | Empfehlung |
|---|---|
| `trusted` und dauerhaft gemerkte Befehle | Bis zur Umsetzung aus der Auswahl nehmen. Bereits gespeichertes `trusted` niemals durch ein Update still aufwerten. Falls Wiederholung nötig ist, nur strukturierte, eng begrenzte Aktionen pro Client und Ziel merken. Ein identischer Shell-String kann in geänderter Umgebung anders wirken. |
| Terminalfreigabe | Keine Agenteneingaben in eine interaktive Nutzershell schreiben. Bei interaktiver Arbeit an den Nutzer übergeben. Weder Terminalverlauf noch Passworteingaben automatisch zurückgeben. |
| Upload und Download | Lokale Quelle bzw. Ziel vom Nutzer auswählen lassen. Richtung, beide Pfade, Größe und Überschreiben anzeigen. Verzeichnisgrenzen, Links, Mengenlimits, Abbruch und Aufräumen vor Freischaltung testen. |
| Docker-Neustart, Compose und Stat | Jede Aktion einzeln einstufen. Einen Neustart an die konkret angezeigte Containeridentität binden. Für Metadaten nur benötigte Felder zurückgeben. |

## Abnahmetests vor einem Release

Die folgenden Tests sind **Vorschläge**. Sie sind durch die grünen Bestandsprüfungen nicht automatisch abgedeckt.

| Test | Erwartetes Ergebnis |
|---|---|
| Client wartet auf Entscheidung, wird abgelehnt oder trennt sich | Kein Toolkatalog und keine Hostdaten vor Zustimmung. Danach keine offenen Karten oder aktiven Vorgänge. |
| Host umbenennen, löschen und neu anlegen, auch über hop | Keine Übernahme alter Rechte durch ein anderes Ziel. Eine explizite Sperre bleibt beim Umbenennen erhalten. |
| Während einer offenen Karte Rechte senken, Host wechseln oder neu verbinden | Alte Karte kann keine Aktion mehr starten. Der Fake-Executor zählt null Starts. |
| Gleichzeitige Antworten, Fristablauf und Kill | Höchstens eine Entscheidung, keine Ausführung nach Ablauf oder Widerruf. Mit kontrollierter Uhr und blockierbaren Fakes testen. |
| Kill während Login, Kanalöffnung, Lesen und Ausführung | Alle Agentenvorgänge enden innerhalb der festgelegten Abbruchfrist. Eine parallel geöffnete Nutzershell bleibt verwendbar. |
| Typfehler in Einstellungen, Schreibfehler und parallele Änderungen, danach Neustart | Keine unbeabsichtigte Aktivierung oder Wiederherstellung entzogener Rechte. Persistenzfehler sind sichtbar. |
| Synthetische vertrauliche Marker in Dateien, Logs, Argumenten und Fehlern | Keine Marker in automatischen Diagnosen, JSONL, rotiertem Log oder OS-Meldungen. Auch die Prozesslisten-Ausweichvariante prüfen. |
| Unterschiedliche Shell- und SFTP-Sicht, geänderter Dateityp, blockierender Leser | Kein automatischer Zugriff bei unsicherer Zuordnung. Beide Lesetools halten Grenzen für Typ, Bytes und Zeit ein. |
| Zwei lokale Testkonten auf Windows und Unix | Nur das zugehörige Konto erreicht den Socket. Ungeeignete Verzeichnisrechte verhindern den Start. |
| Terminalfokus, mehrzeilige Aktionen, Skalierung, verspätete Events | Keine Freigabe durch Eingabe außerhalb der Karte. Aktion vollständig prüfbar, erledigte Karten bleiben entfernt. |

## Prüfstand und Grenzen

Geprüft wurden der lokale Diff einschließlich ungetrackter Agent-Dateien, die MCP-Bridge, die Go-Services, relevante Stellen in hop, Wails-Anbindung, Svelte-Zustand, Karten, Einstellungen, Statusanzeige und vorhandene Tests. Maßstab waren [MCP](.spike-spec/features/mcp.md), [Rollen](.spike-spec/shared/roles.md), [Freigaben](.spike-spec/features/appr.md), [Audit](.spike-spec/features/aud.md) und die Abläufe [Verbindung](.spike-spec/flows/agent-connect.md) und [Befehl](.spike-spec/flows/agent-approve.md). Die Spezifikationslinks verweisen auf den lokalen Entwurf.

| Ausgeführt | Ergebnis |
|---|---|
| `go test -count=1 ./...` | bestanden |
| `go test -race -count=1 ./internal/mcpbridge ./services` | bestanden |
| `GOWORK=off` mit `go test -count=1 ./internal/mcpbridge ./services` | bestanden mit hop aus go.mod |
| `pnpm --dir frontend check` | 0 Fehler, 0 Warnungen |

Der Race Detector prüft ausgeführte Speicherzugriffe. Er belegt keine korrekte Reihenfolge von Dateischreibvorgängen oder Freigaben. Der vorhandene [Flow-Test](services/agent_flow_test.go#L115) nutzt eine simulierte Gegenstelle. Nicht durchgeführt wurden Live-Tests an SSH-Zielen, Interaktion mit dem Betriebssystem, ein plattformübergreifender ACL-Test oder ein vollständiges Audit der Abhängigkeiten.

Für Änderungen am gemeinsamen Store, an SSH oder SFTP gilt [AGENTS.md](AGENTS.md). Benötigte Funktionen zuerst separat in hop umsetzen. Vor dem hui-Release eine getaggte hop-Version einbinden und mit deaktiviertem Workspace `just ci` ausführen.
