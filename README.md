# MAYDAY MODE: static version (GitHub Pages / Vercel)

These are plain files. There is no server to run. The facilitator's browser tab acts as the game server, and phones and the projector connect to it directly, peer-to-peer, through PeerJS's free public connection service. No accounts, keys or build step are needed.

| Page | Who opens it |
|---|---|
| `host.html` | Facilitator, on a laptop. **This tab is the game. Keep it open.** |
| `play.html` | Players, on their phones. They type the crew code, e.g. `K7Q-ABCD`, or scan the QR. |
| `screen.html` | Projector. Open it with the **Projector** button on the dashboard. |
| `index.html` | Home page with a join box. |

## Put it online

### GitHub Pages
1. Create a new repository on github.com (public is easiest).
2. Choose **Add file → Upload files**, then drag in **everything in this folder**: `index.html`, `host.html`, `play.html`, `screen.html` and the `css`, `js` and `fonts` folders. Commit.
3. Go to **Settings → Pages**. Under *Build and deployment*, choose **Deploy from a branch**, branch **main**, folder **/ (root)**, then **Save**.
4. After about a minute the site is live at `https://<your-username>.github.io/<repo-name>/`.

### Vercel
1. Put the files in a GitHub repository as above.
2. On vercel.com: **Add New → Project**, import the repository, set *Framework Preset* to **Other**, and leave the build command empty. Choose **Deploy**.
3. Or, with Node installed, run `npx vercel` inside this folder.

### Just try it locally
Opening the files with a double-click won't work, because browsers block some features on `file://`. Serve the folder instead:
`python3 -m http.server 8080`, then open `http://localhost:8080/host.html`.

## On the day
1. Open `host.html` on the facilitator laptop. Wait until the chip at the top reads **Room ABC · 0 linked** with a green dot.
2. Create the event, add crews, generate the scenario. Show the codes or QR codes on the projector.
3. Plug the laptop in and turn off sleep. **Closing or refreshing the facilitator tab ends the event.** The browser asks before it lets you leave.
4. Put the dashboard and the projector in separate windows. If the projector is in another tab of the same window, the dashboard tab is hidden and the browser may slow it down.

## Known limits
- **Network.** Phones connect directly to the facilitator laptop over WebRTC. Most home, 4G/5G and hotspot networks allow this. Some school and corporate Wi-Fi block it; phones then see "Reconnecting". The reliable fix is a **phone hotspot**, with the laptop and players either on the hotspot or on mobile data.
- **Signalling service.** Devices find each other through the free public PeerJS server (`0.peerjs.com`). Only connection set-up goes through it; game traffic flows directly between devices. If that service is down or blocked, use the Node version in the main project instead.
- **No PIN.** Whoever opens `host.html` runs their own separate room. Players can only join the room whose code they type.
- **Saved scenarios** for rematches are stored in the facilitator's browser (localStorage), on that laptop only.
