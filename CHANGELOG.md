## [0.6.2]

### Fixed

- Notes not sent yet no longer go out of sight when the view shows another file. A line under the part says so, such as "2 notes on gate.stl not sent yet", and a press on it brings that file and its notes back.

## [0.6.1]

### Fixed

- Notes tell the agent when the version they were made on was saved. They wait while the agent works, so it may have saved the file again before it reads them.
- While a newer version of a large file is being read, the pane says so instead of "Following".

## [0.6.0]

### Added

- Draw on the page over a 3D view with `j10t.page-drawing` 0.12.0, and the agent is told which part lies under each mark, by its name, and where on it.
- The names of bodies are read from 3MF and STEP files, and from the plate a slicer saved.

## [0.5.0]

### Added

- The colours a 3MF or STEP file holds are shown, per body or face. In a file with several bodies, each one without a colour gets a colour of its own.
- The agent that shows a part is told whether it was drawn, or what the reader said was wrong with the file.

## [0.4.0]

### Added

- What changed: an agent can show a part with its old version, and a switch shows what was added in green and what was taken away in see-through coral.

## [0.3.2]

### Changed

- In a note, Enter keeps it and Shift+Enter makes a new line. Only **Send** sends.

## [0.3.1]

### Fixed

- A part an agent shows comes to the front, also when the view was already open behind another tab.
- The agent is told when the view is in front on no page: on a phone at the chat, or with the session open nowhere.

## [0.3.0]

### Added

- Notes on a part: tap spots, say what is wrong there, and send them to the session's agent together, with pictures.

### Fixed

- **Choose file…** no longer gets stuck when the folder of the file shown is gone.

## [0.2.0]

### Changed

- Agents are offered the tool only in a session with a 3D view, or below a workspace with one. Add a view there if they no longer find it.

## [0.1.0]

### Added

- First version.
