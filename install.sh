#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
METADATA_FILE="${SCRIPT_DIR}/metadata.json"

if [[ ! -f "${METADATA_FILE}" ]]; then
    echo "metadata.json not found in ${SCRIPT_DIR}" >&2
    exit 1
fi

if ! command -v gnome-extensions >/dev/null 2>&1; then
    echo "gnome-extensions command not found" >&2
    exit 1
fi

UUID="$(sed -n 's/.*"uuid":[[:space:]]*"\([^"]*\)".*/\1/p' "${METADATA_FILE}" | head -n 1)"

if [[ -z "${UUID}" ]]; then
    echo "Failed to read extension UUID from metadata.json" >&2
    exit 1
fi

TARGET_DIR="${HOME}/.local/share/gnome-shell/extensions/${UUID}"

usage() {
    cat <<EOF
Usage: ./install.sh [--enable] [--link] [--restart-shell]

Options:
  --enable         Enable the extension after install.
  --link           Install by symlink instead of copying files.
  --restart-shell  Try to restart GNOME Shell after install.
  --help           Show this help text.
EOF
}

is_extension_visible() {
    gnome-extensions info "${UUID}" >/dev/null 2>&1
}

ENABLE_AFTER_INSTALL=0
LINK_MODE=0
RESTART_SHELL=0

for arg in "$@"; do
    case "${arg}" in
        --enable)
            ENABLE_AFTER_INSTALL=1
            ;;
        --link)
            LINK_MODE=1
            ;;
        --restart-shell)
            RESTART_SHELL=1
            ;;
        --help)
            usage
            exit 0
            ;;
        *)
            echo "Unknown option: ${arg}" >&2
            usage >&2
            exit 1
            ;;
    esac
done

mkdir -p "$(dirname "${TARGET_DIR}")"

if [[ -L "${TARGET_DIR}" || -d "${TARGET_DIR}" ]]; then
    rm -rf "${TARGET_DIR}"
fi

if [[ "${LINK_MODE}" -eq 1 ]]; then
    ln -s "${SCRIPT_DIR}" "${TARGET_DIR}"
    echo "Linked ${SCRIPT_DIR} -> ${TARGET_DIR}"
else
    mkdir -p "${TARGET_DIR}"

    while IFS= read -r -d '' path; do
        rel_path="${path#"${SCRIPT_DIR}/"}"

        case "${rel_path}" in
            .git|.git/*)
                continue
                ;;
        esac

        dest_path="${TARGET_DIR}/${rel_path}"

        if [[ -d "${path}" ]]; then
            mkdir -p "${dest_path}"
        else
            install -Dm644 "${path}" "${dest_path}"
            if [[ -x "${path}" ]]; then
                chmod +x "${dest_path}"
            fi
        fi
    done < <(find "${SCRIPT_DIR}" -mindepth 1 -print0)

    echo "Installed files to ${TARGET_DIR}"
fi

if [[ "${ENABLE_AFTER_INSTALL}" -eq 1 ]]; then
    if is_extension_visible; then
        gnome-extensions enable "${UUID}"
        echo "Enabled ${UUID}"
    else
        echo "Installed ${UUID}, but GNOME Shell has not indexed it yet." >&2
        if [[ "${XDG_SESSION_TYPE:-}" == "wayland" ]]; then
            echo "On Wayland, log out and back in once, then run: gnome-extensions enable ${UUID}" >&2
        else
            echo "Restart GNOME Shell or log out and back in, then run: gnome-extensions enable ${UUID}" >&2
        fi
    fi
fi

if [[ "${RESTART_SHELL}" -eq 1 ]]; then
    if [[ "${XDG_SESSION_TYPE:-}" == "wayland" ]]; then
        echo "Skipping GNOME Shell restart on Wayland. Log out and back in to reload the shell." >&2
    else
        busctl --user call org.gnome.Shell /org/gnome/Shell org.gnome.Shell Eval s 'Meta.restart("GnomeIsle install.sh")' >/dev/null
        echo "Requested GNOME Shell restart"
    fi
fi

echo "Extension UUID: ${UUID}"
echo "Install target: ${TARGET_DIR}"
