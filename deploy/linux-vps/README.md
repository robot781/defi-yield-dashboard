# Linux VPS (memem@167.86.88.104) deployment

Replaces Windows Task Scheduler "DeltaZero paper tick trigger" (every 10 min):
`gh workflow run paper-engine -R robot781/defi-yield-dashboard`.

Secret: `/home/memem/secrets/delta-zero-paper-tick/gh.env` (mode 600), one line:
```
GH_TOKEN=<token from `gh auth token` on the PC, needs repo + workflow scopes>
```
(`gh auth login` on the VPS stores the token in `/home/memem/.config/gh/hosts.yml` instead; either works,
the unit passes GH_TOKEN from the env file, which takes precedence.)

Install:
```
sudo apt-get install -y gh   # gh 2.45.0 from Ubuntu 24.04 universe
sudo cp deploy/linux-vps/delta-zero-paper-tick.{service,timer} /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now delta-zero-paper-tick.timer
```
