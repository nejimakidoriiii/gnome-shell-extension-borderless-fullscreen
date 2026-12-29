FROM node:24-trixie-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
        ca-certificates dbus-daemon dconf-gsettings-backend foot gir1.2-glib-2.0 \
        gnome-shell gnome-shell-common fonts-dejavu-core libegl-mesa0 libgl1-mesa-dri \
        libglib2.0-bin mesa-libgallium make node-typescript python3 shellcheck \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /opt/borderless-fullscreen
COPY . .
RUN chown -R node:node /opt/borderless-fullscreen
USER node
CMD ["make", "test"]
