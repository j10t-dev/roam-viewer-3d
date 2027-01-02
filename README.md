# 3D view

A pane beside the conversation that shows an STL, 3MF or STEP file as a part you can turn. Save the file again and the part changes, while your angle and zoom stay. Tap a spot to say what is wrong there, and your notes go to the session's agent with a picture.

![A 3D view showing a bracket from a STEP file, with two numbered notes on it waiting to be sent](docs/3d-view.png)

## Install

```sh
pi-roam plugin install git:github.com/j10t-dev/roam-viewer-3d
```

It needs Pi Roam 1.12 or newer, and a browser with WebGL.

## Use it

1. In a session, press **+** beside the tabs, then **New…**, then **3D view**.
2. Press **Choose file…** and pick a file on any machine you can use there.
3. Drag to turn the part, scroll or pinch to zoom, and drag with the right button or two fingers to move it.

Each view shows one file. Make a second view to see two parts side by side.

**Colours** that a 3MF or STEP file holds are shown, per body or face. In a file with several bodies, each body the file gives no colour gets a calm one, the same every time the file is opened, and faces without a colour have their body's. A single body without a colour is orange.

**To tell the agent what to change,** tap or click the part. A numbered dot marks the spot, and a box opens for your note. Enter keeps the note and sends nothing; Shift+Enter makes a new line. Tap other spots to add more, up to 16, then press **Send** to send them all. **Take back** removes a note. To change one you kept, press it in the list or tap its dot. Notes wait in your browser until you send them, also when you reload the page. If the view goes on to another file meanwhile, a line under the part says so, such as "2 notes on gate.stl not sent yet". Press it to bring that file and its notes back.

**To draw over it,** use the pen of [Draw on the page](https://github.com/j10t-dev/roam-page-drawing), if it is installed. The agent is then told which part lies under each mark and where on it: the name of the file, or of the body in a file with several, such as `"Hopper" (body 3 of 7 in "plate.3mf")`. A body without a name goes by its place in the file.

**To see what changed,** ask the agent to show the part with its old version. A switch then appears under the part: **Show what changed since** the old file. Turn it on, and what was added is green, what was taken away is see-through coral, and the rest is grey, whatever colours the part had. Turn it off for the plain part.

**To let agents show you parts,** add a 3D view to the workspace: press **…** beside its name in the sidebar, then **New…**, then **3D view**. It can stay empty. The agents of every session in that workspace can then show you files, each in a view of its own session. Agents elsewhere are not offered the tool. When an agent shows a part, the view comes to the front on every screen that has the session open. On a narrow screen, such as a phone, what you were looking at stays, and the view is one tap away in the tabs at the top. Adding a view to a single session does the same for that session alone.

## How it works

- **Following:** while the pane is in front, it looks at the file every two seconds. It loads a new version once two looks in a row find the same size and time, so that a program can finish writing.
- **When a file can't be read,** is cut short, or its machine is off: the last version stays, and the pane says why. It keeps trying, and a file that isn't there yet shows as soon as it is.
- **Access:** the view stores only which file it shows. Whoever looks at it reads the file through Pi Roam's own Files, with their own access. Nothing is ever written to the file.
- **Notes:** they arrive in the chat as your own message. Each has its spot in the file's own millimetres and which way the surface faces there. The message also names the file, when the version you saw was saved, and the space the part takes up. Pictures go with it as attachments, each note seen from where you wrote it.
- **What changed:** both versions keep the place they have in their files, and nothing is lined up for you. The colours are worked out while drawing, for what you can see from where you look: turn the part to see its other sides.
- **What lies under a drawing:** the view remembers the part and the angle when the pen is pressed. Once the drawing is sent, 32 × 32 spots spread over each mark are looked up in the part, so that what hides behind something isn't named. An arrow that ends just beside a body still names it. Where an old version is laid over the part, what was taken away is told as that.
- **Names of bodies** are the ones in the file. A plate saved by PrusaSlicer, OrcaSlicer or Bambu Studio has them in the slicer's own list, which is read too: several pieces of one thing all go by its name.
- **Reading:** [three.js](https://threejs.org) reads STL and 3MF and draws the part. [OpenCascade](https://github.com/kovacsv/occt-import-js) reads STEP. Everything happens in the browser.
- **Parts stand as in a slicer:** millimetres, Z up, on a 10 mm grid.
- **Telling the agent:** after a view is in front, a page with it says whether it drew the part, once it has looked at the file again. The agent waits up to eight seconds for that.

OpenCascade's build turns text into code when it starts, which Pi Roam's page forbids. It therefore runs in a background worker with rules of its own, and the page's rules stay as they are.

## Limits

- Files of up to 100 MB.
- STEP is slow. Most files take a few seconds. One of 40 MB took about 30 seconds and 1.5 GB of memory on a laptop, which is too much for most phones.
- Hiding the pane, or locking the phone, stops a load that isn't finished. It starts again when the pane shows.
- An STL part is one colour: the file has no bodies to tell apart.
- The filament colours that a slicer such as PrusaSlicer keeps in its own settings inside a 3MF are not read, nor are painted areas. Pictures wrapped round a part and see-through colours are not drawn.
- Bodies without colours are coloured by their order in the file, so adding or removing one can change the colours of those after it.
- An STL file doesn't say its unit. It is read as millimetres, as slicers do.
- It adds about 190 KB, compressed, to every page of Pi Roam, and another 7.6 MB the first time a STEP file is opened.
- Notes can be left only in a session, by a person who may send messages there. The pictures are stored on the machine the file is on, like other attachments, so that machine has to be reachable to send.
- A change too small to see isn't coloured: about 0.1 mm on a part 200 mm long, until you zoom in.
- What changed is right only for parts with closed surfaces, which a part to print has. A round surface saved with another fineness can show thin streaks of both colours where nothing changed.
- A body covered by less than a thirtieth of a mark may not be named. In a drawing sent after a reload of the page, none is.
- Without Draw on the page installed, the page reports once that nobody listens (`registry_undeclared`). Nothing else changes.
- It doesn't slice, measure, edit or show toolpaths.

## For agents

One tool, offered where a 3D view was added, in the session or in a workspace above it:

`tools.j10t__viewer_3d__view__show({ path, old?, machine?, view? })` shows people a part file and answers `{ view, machine, path, old?, inFront, drawn, error?, note? }`.

- `path` is full, or relative to the working folder. The file need not exist yet.
- `old` is the version before, a file on the same machine, which the person can lay over the new one with a switch that starts off. Export both from the same origin and the same way round. Keep a copy before writing over a file. A call without `old` takes the switch away.
- `machine` is the one the agent works on when left out.
- `view` is the session's own first 3D view when left out. If it has none, one is made. A view in a workspace above is left alone.
- Call it once per file, and again to give another `old`. The view follows later changes by itself.
- `inFront` is whether the view is in front on a page that has the session open. When it isn't, `note` says why and what to tell people: they are on a narrow screen, a page didn't answer within three seconds, or no page has the session open. A page in a background browser tab counts as well.
- `drawn` is whether a page with the view in front read the file and drew the part. When none could, `error` has the words the pane shows, such as why the file can't be read. When nobody could say, `note` says why: no page has the view in front, or after eight seconds none had drawn it and one had still not said.
- The old version isn't read until its switch is on, so nothing is said about it.
- The agent doesn't see the part.

## Develop

```sh
npm install --ignore-scripts
npm run format
npm run check
npm test
npm run test:page   # needs Chrome or Chromium
```

`vendor/` holds [Draw on the page](https://github.com/j10t-dev/roam-page-drawing) as `npm pack` made it, for its contract and for the tests: npm no longer fetches packages from git. For a newer one, pack it there, put the file here and run `npm install --ignore-scripts ./vendor/<file>`. Only a change of its `contract.web.ts` asks for that.

The tests read a made-up bracket in `test/parts`. MIT. `occt-import-js` and OpenCascade are LGPL-2.1, and are installed as they are published.
