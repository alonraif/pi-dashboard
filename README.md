# Pi dashboard

A web page for your Raspberry Pi, Orange Pi, NUC or other small Debian or Ubuntu computer. One command installs it. Then you install, configure and watch your home network tools on the page.

![The dashboard](docs/dashboard.png)

## Install

Run this on the computer:

```bash
curl -fsSL https://raw.githubusercontent.com/alonraif/pi-dashboard/main/install.sh | sudo bash
```

The command shows an address and a setup code. Open the address in a browser, enter the code, and set a password.

You need a 64-bit system (arm64 or amd64) with systemd: Debian 12 or later, DietPi, Armbian, Raspberry Pi OS or Ubuntu 24.04 or later. The installer selects the packages for your processor.

Options go after `bash -s --`:

| Option | Use |
|---|---|
| `--port 8080` | Use a different port. The default is 80, or 8080 if port 80 is in use. |
| `--allow 10.0.0.0/24` | Allow only this network. You can repeat the option. |

## Tools

| Tool | Use | Source of the latest version |
|---|---|---|
| [Twingate Connector](https://www.twingate.com/docs/connectors-on-linux) | Access to your home network when you are away | Twingate package repository |
| [AdGuard Home](https://github.com/AdguardTeam/AdGuardHome) | Blocks ads for each device that uses the computer for DNS | GitHub releases, with a checksum test |
| [Uptime Kuma](https://github.com/louislam/uptime-kuma) | Shows when a server or a website stops | Docker image `louislam/uptime-kuma:2-slim` |
| [Speedtest Tracker](https://docs.speedtest-tracker.dev) | History of your internet speed | Docker image `lscr.io/linuxserver/speedtest-tracker` |
| [NetAlertX](https://github.com/netalertx/NetAlertX) | List of the devices on your network | Docker image `ghcr.io/netalertx/netalertx` |

The page shows each step of an installation, and then the live data of the tool. **Update** installs the latest version and keeps your settings. The dashboard installs Docker when a tool needs it.

If a tool is already on the computer, the dashboard shows its data and does not install it again. It finds the service `adguardhome`, the service `twingate-connector`, and containers with the names `uptime-kuma`, `speedtest-tracker` and `netalertx`.

Before a large download, the dashboard measures the write speed of the storage. If it is below 5 MB each second, the page tells you first, because a slow memory card can stop the other tools during the download.

## Updates

The dashboard reads the number of its latest release from GitHub 1 time a day. The check sends no data about your computer. The section **Updates** on the page has these controls:

- **Check now** looks for a new version immediately.
- **Update the dashboard** installs it. Your settings, passwords and tools stay. You sign in again after the update. If the new version does not start, the old version comes back.
- **Update the dashboard automatically** and **Update the tools automatically** are off at first. These updates start between 3 and 5 at night, one at a time. The page shows the last results.

Before an update of Uptime Kuma, Speedtest Tracker or NetAlertX, the dashboard makes a copy of the data. If the new version of a tool does not start, the old version runs again. After a failed automatic update, the dashboard does not try that tool again for 7 days.

## Commands

```
sudo pi-dashboard status              Show the tools and their state
sudo pi-dashboard reset-password      Show a new setup code
sudo pi-dashboard install twingate    Install a tool from the terminal
sudo pi-dashboard allow auto          Allow the networks that this computer is connected to
sudo pi-dashboard update              Install the latest version of the dashboard
sudo pi-dashboard uninstall           Remove the dashboard. The tools and their data stay.
```

## Security

- **Two parts.** The web server runs as a user without permissions. A separate service runs as root, and it accepts only a fixed list of tools, actions and checked values. It never runs a command from a request.
- **Network rules.** Only the allowed networks can open the dashboard, the tools and the DNS server. The default is each network that the computer is connected to. To change this, use **Network access** on the page. If you connect the computer to a guest or public network, set your own networks first.
- **Secrets.** The dashboard keeps only a hash of its password. It does not keep the passwords of the tools. The Twingate tokens are in `/etc/twingate/connector.conf`, which only root can read. The install log hides secrets.
- **No HTTPS.** The page uses HTTP, so a person who can read the traffic of your network can read what you type. If you do not trust the network, use an SSH tunnel (`ssh -L 8080:127.0.0.1:80 user@pi`), or enter the Twingate tokens in a terminal with `sudo pi-dashboard install twingate`.
- **NetAlertX** scans the networks that you enter. Scan only a network that you own or manage.

## Data

| Folder | Contents |
|---|---|
| `/var/lib/pi-dashboard/data` | Data of Uptime Kuma, Speedtest Tracker and NetAlertX |
| `/opt/AdGuardHome` | AdGuard Home and its data |
| `/etc/pi-dashboard/config.json` | Port and allowed networks |

If you install a tool again, the old data gets the ending `.old` and a number. The dashboard does not delete it.

## Roadmap

- **Primary and backup.** A setting in the dashboard that connects 2 computers, so that the home network keeps DNS when one of them stops:
  - A shared virtual IP address for DNS. It moves to the backup when the primary or its ad blocker stops, for example with keepalived.
  - A scheduled copy of the AdGuard Home settings from the primary to the backup.
  - 1 Twingate Connector on each computer.
  - Uptime Kuma on the backup, so that it can report a failure of the primary.

## Development

The dashboard uses only the Python standard library and has no build step. `tests/run.sh` starts a Debian container with systemd, runs the installer there, and tests the sign-in, the request rules and the tools that you name:

```bash
tests/run.sh adguard kuma speedtest netalertx
tests/update_test.sh                       # Updates, and the return to the old version
python3 -B tests/night_test.py             # The plan of the automatic updates
BASE=ubuntu:24.04 tests/run.sh adguard     # A different system
```

Each release has a tag such as `v1.1.0`, and `VERSION` in `app/common.py` has the same number. Installed dashboards find only releases, not single commits.
