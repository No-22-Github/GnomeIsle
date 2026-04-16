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
SETTINGS_SCHEMA="$(sed -n 's/.*"settings-schema":[[:space:]]*"\([^"]*\)".*/\1/p' "${METADATA_FILE}" | head -n 1)"

if [[ -z "${UUID}" ]]; then
    echo "Failed to read extension UUID from metadata.json" >&2
    exit 1
fi

TARGET_DIR="${HOME}/.local/share/gnome-shell/extensions/${UUID}"
TARGET_PARENT_DIR="$(dirname "${TARGET_DIR}")"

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

log() {
    echo "[install] $*"
}

fail() {
    echo "[install] $*" >&2
    exit 1
}

has_settings_schema() {
    [[ -n "${SETTINGS_SCHEMA}" ]]
}

compile_schemas_if_needed() {
    local schema_dir="$1"

    if [[ ! -d "${schema_dir}" ]]; then
        if has_settings_schema; then
            fail "settings-schema is declared in metadata.json, but ${schema_dir} does not exist"
        fi

        return 0
    fi

    if ! command -v glib-compile-schemas >/dev/null 2>&1; then
        fail "glib-compile-schemas command not found; required because this extension declares a settings schema"
    fi

    glib-compile-schemas --strict "${schema_dir}"

    if [[ ! -f "${schema_dir}/gschemas.compiled" ]]; then
        fail "schema compilation did not produce ${schema_dir}/gschemas.compiled"
    fi

    log "Compiled schemas in ${schema_dir}"
}

validate_installation() {
    local schema_dir="$1"

    [[ -e "${TARGET_DIR}/metadata.json" ]] || fail "install incomplete: metadata.json missing in ${TARGET_DIR}"
    [[ -e "${TARGET_DIR}/extension.js" ]] || fail "install incomplete: extension.js missing in ${TARGET_DIR}"

    if has_settings_schema; then
        [[ -d "${schema_dir}" ]] || fail "install incomplete: schemas directory missing in ${schema_dir}"
        [[ -f "${schema_dir}/gschemas.compiled" ]] || fail "install incomplete: ${schema_dir}/gschemas.compiled missing"
    fi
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

mkdir -p "${TARGET_PARENT_DIR}"

if [[ -L "${TARGET_DIR}" || -d "${TARGET_DIR}" ]]; then
    rm -rf "${TARGET_DIR}"
fi

if [[ "${LINK_MODE}" -eq 1 ]]; then
    ln -s "${SCRIPT_DIR}" "${TARGET_DIR}"
    log "Linked ${SCRIPT_DIR} -> ${TARGET_DIR}"
else
    mkdir -p "${TARGET_DIR}"

    while IFS= read -r -d '' path; do
        rel_path="${path#"${SCRIPT_DIR}/"}"

        case "${rel_path}" in
            .git|.git/*|.codex|.codex/*|.claude|.claude/*)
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

    log "Installed files to ${TARGET_DIR}"
fi

SCHEMA_DIR="${TARGET_DIR}/schemas"
if [[ "${LINK_MODE}" -eq 1 ]]; then
    SCHEMA_DIR="${SCRIPT_DIR}/schemas"
fi

compile_schemas_if_needed "${SCHEMA_DIR}"
validate_installation "${SCHEMA_DIR}"

if [[ "${ENABLE_AFTER_INSTALL}" -eq 1 ]]; then
    if is_extension_visible; then
        gnome-extensions enable "${UUID}"
        log "Enabled ${UUID}"
    else
        echo "[install] Installed ${UUID}, but GNOME Shell has not indexed it yet." >&2
        if [[ "${XDG_SESSION_TYPE:-}" == "wayland" ]]; then
            echo "[install] On Wayland, log out and back in once, then run: gnome-extensions enable ${UUID}" >&2
        else
            echo "[install] Restart GNOME Shell or log out and back in, then run: gnome-extensions enable ${UUID}" >&2
        fi
    fi
fi

if [[ "${RESTART_SHELL}" -eq 1 ]]; then
    if [[ "${XDG_SESSION_TYPE:-}" == "wayland" ]]; then
        echo "[install] Skipping GNOME Shell restart on Wayland. Log out and back in to reload the shell." >&2
    else
        busctl --user call org.gnome.Shell /org/gnome/Shell org.gnome.Shell Eval s 'Meta.restart("GnomeIsle install.sh")' >/dev/null
        log "Requested GNOME Shell restart"
    fi
fi

log "Extension UUID: ${UUID}"
log "Install target: ${TARGET_DIR}"
