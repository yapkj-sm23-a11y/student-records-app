#!/bin/bash -xe
# Phase 3/4: web app ONLY. Database is Amazon RDS; credentials come from
# AWS Secrets Manager (secret "Mydbsecret", created with Script-1).
# Launch with IAM instance profile: LabInstanceProfile.
# >>> Change this to your own GitHub repo's zip link <<<
APP_ZIP_URL="https://github.com/YOUR-USERNAME/student-records-app/archive/refs/heads/main.zip"

apt update -y
apt install -y nodejs npm unzip wget mysql-client

# --- Get the app code ---
mkdir -p /opt/studentapp /tmp/app
wget -q -O /tmp/app.zip "$APP_ZIP_URL"
unzip -q -o /tmp/app.zip -d /tmp/app
cp -r /tmp/app/*/. /opt/studentapp/
cd /opt/studentapp
npm install --omit=dev

# --- Run the app as a systemd service ---
useradd --system --no-create-home --shell /usr/sbin/nologin studentapp || true
chown -R studentapp:studentapp /opt/studentapp
cat > /etc/systemd/system/studentapp.service <<'UNIT'
[Unit]
Description=Student Records web app
After=network-online.target
Wants=network-online.target

[Service]
User=studentapp
WorkingDirectory=/opt/studentapp
Environment=APP_PORT=80
Environment=AWS_REGION=us-east-1
Environment=APP_SECRET_NAME=Mydbsecret
AmbientCapabilities=CAP_NET_BIND_SERVICE
ExecStart=/usr/bin/node index.js
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable --now studentapp
