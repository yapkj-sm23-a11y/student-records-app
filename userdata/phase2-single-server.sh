#!/bin/bash -xe
# Phase 2: web app + MySQL on ONE EC2 instance (Ubuntu).
# >>> Change this to your own GitHub repo's zip link <<<
APP_ZIP_URL="https://github.com/YOUR-USERNAME/student-records-app/archive/refs/heads/main.zip"

apt update -y
apt install -y nodejs npm unzip wget mysql-server

# --- Get the app code ---
mkdir -p /opt/studentapp /tmp/app
wget -q -O /tmp/app.zip "$APP_ZIP_URL"
unzip -q -o /tmp/app.zip -d /tmp/app
cp -r /tmp/app/*/. /opt/studentapp/
cd /opt/studentapp
npm install --omit=dev

# --- Local MySQL database (same schema as the original lab) ---
mysql -u root -e "CREATE USER 'nodeapp'@'%' IDENTIFIED WITH mysql_native_password BY 'student12';" \
  || mysql -u root -e "CREATE USER 'nodeapp'@'%' IDENTIFIED BY 'student12';"
mysql -u root -e "GRANT ALL PRIVILEGES ON *.* TO 'nodeapp'@'%'; FLUSH PRIVILEGES;"
mysql -u root -e "CREATE DATABASE STUDENTS;"
mysql -u root -e "USE STUDENTS; CREATE TABLE students(
            id INT NOT NULL AUTO_INCREMENT,
            name VARCHAR(255) NOT NULL,
            address VARCHAR(255) NOT NULL,
            city VARCHAR(255) NOT NULL,
            state VARCHAR(255) NOT NULL,
            email VARCHAR(255) NOT NULL,
            phone VARCHAR(100) NOT NULL,
            PRIMARY KEY ( id ));"
mysql -u root STUDENTS < /opt/studentapp/seed.sql   # sample records (delete this line if you don't want them)
sed -i 's/.*bind-address.*/bind-address = 0.0.0.0/' /etc/mysql/mysql.conf.d/mysqld.cnf
systemctl enable mysql
systemctl restart mysql

# --- Run the app as a systemd service (auto-restarts, survives reboot) ---
useradd --system --no-create-home --shell /usr/sbin/nologin studentapp || true
chown -R studentapp:studentapp /opt/studentapp
cat > /etc/systemd/system/studentapp.service <<'UNIT'
[Unit]
Description=Student Records web app
After=network-online.target mysql.service
Wants=network-online.target

[Service]
User=studentapp
WorkingDirectory=/opt/studentapp
Environment=APP_PORT=80
Environment=APP_DB_HOST=127.0.0.1
Environment=APP_DB_USER=nodeapp
Environment=APP_DB_PASSWORD=student12
Environment=APP_DB_NAME=STUDENTS
AmbientCapabilities=CAP_NET_BIND_SERVICE
ExecStart=/usr/bin/node index.js
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable --now studentapp
