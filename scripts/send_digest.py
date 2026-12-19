"""Send digest.html by SMTP. Needs env MAIL_HOST, MAIL_PORT (465 = SSL, else STARTTLS), MAIL_USER, MAIL_PASS, MAIL_TO (comma separated), optional MAIL_FROM. Exits 0 with a note if unset."""
import os, smtplib, ssl, sys
from email.message import EmailMessage
from pathlib import Path
env = {k: os.environ.get(k, "") for k in ("MAIL_HOST", "MAIL_PORT", "MAIL_USER", "MAIL_PASS", "MAIL_TO", "MAIL_FROM")}
if not all(env[k] for k in ("MAIL_HOST", "MAIL_USER", "MAIL_PASS", "MAIL_TO")): print("SMTP secrets not set; email skipped (the GitHub issue notification still goes out)."); sys.exit(0)
m = EmailMessage(); m["Subject"] = sys.argv[1]; m["From"] = env["MAIL_FROM"] or env["MAIL_USER"]; m["To"] = env["MAIL_TO"]
m.set_content(Path(sys.argv[2]).read_text()); m.add_alternative(Path(sys.argv[3]).read_text(), subtype="html")
port = int(env["MAIL_PORT"] or 465); ctx = ssl.create_default_context()
if port == 465: s = smtplib.SMTP_SSL(env["MAIL_HOST"], port, context=ctx)
else: s = smtplib.SMTP(env["MAIL_HOST"], port); s.starttls(context=ctx)
s.login(env["MAIL_USER"], env["MAIL_PASS"]); s.send_message(m); s.quit(); print("sent to", env["MAIL_TO"])
