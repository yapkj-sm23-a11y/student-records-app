# Student Records App v2 (BMIT3273)

Upgraded version of the AWS lab student records app. It uses the same `students` table as the lab, so Script-3 migration still works.

## What's new (Rubric criterion 1)

| Feature | Where | Why it earns marks |
|---|---|---|
| Full CRUD (view, add, edit, delete) | `app.js` | Required |
| Server-side validation of every field, plus duplicate email check | `lib/validate.js` | Required (valid and invalid inputs) |
| Instant browser validation | `public/app.js` | Better usability |
| Success and error messages (added, updated, deleted, not found) | `lib/views.js` | Required |
| Delete confirmation popup | `public/app.js` | Required |
| Search (name, email, city, state, phone, address) | `lib/db.js` | Meaningful enhancement |
| Filter by state | toolbar | Meaningful enhancement |
| Click a column header to sort (asc/desc) | table header | Meaningful enhancement |
| Pagination (10/25/50 per page) | bottom of list | Meaningful enhancement |
| Stats cards (total, states, cities, top state) | top of list | Meaningful enhancement |
| CSV export of the current search | Export CSV button | Meaningful enhancement |
| Responsive (table turns into cards on phones) | `public/style.css` | Meaningful enhancement |
| Friendly 404 and "database unavailable" pages | `app.js` | Error handling |

## Extras that support the other criteria

- **Footer and `X-Served-By` header show the instance ID and AZ.** Refresh the page through the ALB and you'll see it switch between instances. Use this as load balancing / HA evidence.
- **`/health`** is a lightweight ALB health-check path (doesn't depend on the DB).
- **`/health/db`** checks whether this instance can reach RDS. Useful for troubleshooting and demos.
- **No hardcoded DB credentials.** On RDS the app reads secret `Mydbsecret` from Secrets Manager through LabRole.
- **SQL injection safe** (parameterised queries) and **XSS safe** (all output escaped), plus security headers.
- **Runs as a systemd service** under a non-root user. It restarts automatically if it crashes, and starts on boot, so an AMI made from it works in the Auto Scaling group.
- **Graceful shutdown** on scale-in, and keep-alive tuned to the ALB timeout to avoid random 502s.

## Deploy

1. Create a **public GitHub repo** (e.g. `student-records-app`) and upload everything in this folder to the repo root. The commit history also counts as "version history" evidence.
2. Open `userdata/phase2-single-server.sh` and `userdata/phase3-app-server.sh`. Change `APP_ZIP_URL` to
   `https://github.com/<you>/<repo>/archive/refs/heads/main.zip`
3. **Phase 2:** launch Ubuntu EC2 (public subnet, SG allows HTTP 80) and paste `phase2-single-server.sh` as user data. Wait about 3 to 5 minutes, then open `http://<public-ip>`.
4. **Phase 3:** run Script-1 to create the secret. The secret must have keys `user`, `password`, `host` (RDS endpoint) and `db`. Launch the app server with **LabInstanceProfile** and `phase3-app-server.sh` as user data. Migrate with Script-3, then check `http://<ip>/health/db`.
5. **Phase 4:** create an AMI from the working app server, then the launch template, ALB and ASG. Set the ALB target group health check path to `/health`.

## Troubleshooting (on the instance)

```bash
sudo tail -f /var/log/cloud-init-output.log   # did user data finish?
sudo systemctl status studentapp              # is the app running?
sudo journalctl -u studentapp -n 50           # app logs / DB errors
curl localhost/health/db                      # can it reach the DB?
```

## Test cases for the report (valid + invalid)

| Test | Input | Expected |
|---|---|---|
| Add valid | all fields OK | "Student … was added successfully." |
| Empty fields | blank form | "X is required." on each field |
| Bad email | `abc` | "Enter a valid email address" |
| Duplicate email | an existing email | "This email is already used by another student." |
| Bad phone | `abc123` | "Phone can only contain digits…" |
| Short phone | `0123` | "Phone must have 9 to 15 digits." |
| Name with numbers | `Ali 123` | "Name can only contain letters…" |
| Edit | change city | "…was updated successfully." |
| Delete → Cancel | click Delete, Cancel | record still there |
| Delete → Yes | click Delete, Yes | "…was deleted." |
| Missing record | `/students/9999/edit` | "That student record does not exist" |
| Search / filter / sort / page | e.g. search `kota`, filter Sabah | correct results, "Showing x–y of z" |
