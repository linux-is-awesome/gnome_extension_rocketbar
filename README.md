# <img src="./media/icon.png" width="24"/> Rocketbar 2
[![License: GPL v3](https://img.shields.io/badge/License-GPLv3-blue.svg)](https://github.com/linux-is-awesome/gnome_extension_rocketbar/blob/master/LICENSE)

![](./media/preview.png)

## Install from EGO
<a href="https://extensions.gnome.org/extension/5180" target="_blank" rel="noopener noreferrer">
  <img src="./media/ego-waifu.png" alt="ego logo">
</a>

## Manual Installation

### Latest stable release
```bash
curl -fsSL https://github.com/linux-is-awesome/gnome_extension_rocketbar/releases/latest/download/rocketbar@chepkun.github.com.shell-extension.zip -o rocketbar@chepkun.github.com.shell-extension.zip && gnome-extensions install --force rocketbar@chepkun.github.com.shell-extension.zip && rm rocketbar@chepkun.github.com.shell-extension.zip
```

### Specific version
Replace `<tag>` with a tag from the [releases page](https://github.com/linux-is-awesome/gnome_extension_rocketbar/releases) (e.g. `v2.1_rc2`):

```bash
curl -fsSL https://github.com/linux-is-awesome/gnome_extension_rocketbar/releases/download/<tag>/rocketbar@chepkun.github.com.shell-extension.zip -o rocketbar@chepkun.github.com.shell-extension.zip && gnome-extensions install --force rocketbar@chepkun.github.com.shell-extension.zip && rm rocketbar@chepkun.github.com.shell-extension.zip
```

## Build & Install from Source

### Stable version
```bash
curl -fsSL https://github.com/linux-is-awesome/gnome_extension_rocketbar/archive/refs/heads/master.zip -o gnome_extension_rocketbar.zip && unzip -q -o gnome_extension_rocketbar.zip && (cd gnome_extension_rocketbar-master/scripts && ./install) && rm -rf gnome_extension_rocketbar-master gnome_extension_rocketbar.zip
```

### Unstable version
```bash
curl -fsSL https://github.com/linux-is-awesome/gnome_extension_rocketbar/archive/refs/heads/develop.zip -o gnome_extension_rocketbar.zip && unzip -q -o gnome_extension_rocketbar.zip && (cd gnome_extension_rocketbar-develop/scripts && ./install) && rm -rf gnome_extension_rocketbar-develop gnome_extension_rocketbar.zip
```

## Support

[Report a bug](https://github.com/linux-is-awesome/gnome_extension_rocketbar/issues/new?template=bug_report.md)

[Suggest a feature](https://github.com/linux-is-awesome/gnome_extension_rocketbar/issues/new?template=feature_request.md)

## Disclaimer

- This project has no fixed release schedule; new versions are published when they are ready.
- New releases can sit in the EGO review queue for weeks or months. If you don't want to wait, you can install the latest stable release or any specific release (including pre-releases) manually using the one-liners above.
- This extension is not tested against every third-party extension; the author is not responsible for breakage caused by those interactions.
- GitHub issues and comments on EGO are reviewed when possible; there is no guaranteed response time or fix timeline.

## 🤝 Contributing
Help with testing and creating translations would be highly appreciated.

## Credits

[Just Perfection](https://gitlab.gnome.org/jrahmatzadeh/just-perfection) |
[Dash to Dock](https://github.com/micheleg/dash-to-dock) |
[Tela Icon Theme](https://github.com/vinceliuice/Tela-icon-theme)
