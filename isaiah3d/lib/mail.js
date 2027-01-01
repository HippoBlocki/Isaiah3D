'use strict';
// Transactional email. Every message is saved to the outbox; delivery uses Resend if RESEND_API_KEY + MAIL_FROM are set.
const { q, getSetting, nowIso, J } = require('./core');

const BASE_URL = () => process.env.BASE_URL || globalThis.__BASE_URL || `http://localhost:${process.env.PORT || 3000}`;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const configured = () => !!(process.env.RESEND_API_KEY && process.env.MAIL_FROM);

function wrap(title, bodyHtml) {
  return `<div style="background:#050b1f;padding:24px;font-family:Arial,Helvetica,sans-serif"><div style="max-width:560px;margin:auto;background:#0b1536;border:1px solid #1d3a8a;border-radius:14px;overflow:hidden">
<div style="padding:18px 24px;background:linear-gradient(90deg,#0a1f5c,#0b3a8f);color:#7df9ff;font-size:20px;font-weight:bold">${esc(getSetting('store_name'))}</div>
<div style="padding:24px;color:#dbe6ff;line-height:1.55"><h2 style="margin:0 0 12px;color:#fff">${esc(title)}</h2>${bodyHtml}</div>
<div style="padding:14px 24px;color:#7f93c7;font-size:12px;border-top:1px solid #1d3a8a">This is an automated message about your order. Please do not share your order number publicly.</div></div></div>`;
}

async function sendMail({ to, subject, html, text, kind = 'custom' }) {
  const id = q.run('INSERT INTO outbox(at,to_addr,subject,body,kind,status) VALUES(?,?,?,?,?,?)', nowIso(), to, subject, text || html.replace(/<[^>]+>/g, ' '), kind, 'queued').lastInsertRowid;
  if (!to) { q.run("UPDATE outbox SET status='failed',error='No recipient address' WHERE id=?", id); return; }
  if (!configured()) { q.run("UPDATE outbox SET status='saved',error='Email delivery is not set up; message saved in Outbox only.' WHERE id=?", id); return; }
  try {
    const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: process.env.MAIL_FROM, to: [to], subject, html }) });
    if (!r.ok) throw new Error(`Email service replied ${r.status}`);
    q.run("UPDATE outbox SET status='sent' WHERE id=?", id);
  } catch (e) { q.run("UPDATE outbox SET status='failed',error=? WHERE id=?", String(e.message), id); }
}

function summary(o) {
  const items = J(o.items);
  return `<table style="width:100%;border-collapse:collapse;color:#dbe6ff">${items.map((i) => `<tr><td style="padding:4px 0">${esc(i.name)}${i.color ? ` · ${esc(i.color)}` : ''}${i.quality && i.quality !== 'standard' ? ` · ${esc(i.quality)}` : ''} × ${i.qty}</td><td style="text-align:right">$${(i.unit_cents * i.qty / 100).toFixed(2)}</td></tr>`).join('')}
<tr><td style="padding-top:8px;border-top:1px solid #1d3a8a"><b>Total (pay at pickup)</b></td><td style="padding-top:8px;border-top:1px solid #1d3a8a;text-align:right"><b>$${(o.total_cents / 100).toFixed(2)}</b></td></tr></table>`;
}
const statusLink = (o) => `<p><a style="color:#7df9ff" href="${BASE_URL()}/#/order-status?n=${encodeURIComponent(o.number)}">Check your order status</a> (you will need your order number and this email address).</p>`;

const TEMPLATES = {
  order_received: (o) => ['We received your order ' + o.number, `Hi ${esc(o.name)}, thanks for your order! Your order number is <b>${o.number}</b>.${summary(o)}<p>We will review it and email you when it is approved. Our processing clock runs Monday through Friday. It pauses on Saturday and Sunday, while the store remains open for orders on Saturday.</p>${getSetting('pause_active') === '1' ? `<p><b>Notice:</b> ${esc(getSetting('pause_message'))}</p>` : ''}${statusLink(o)}`],
  order_approved: (o) => ['Your order ' + o.number + ' is approved', `Hi ${esc(o.name)}, good news — your order was approved and is in our print queue.${summary(o)}${statusLink(o)}`],
  printing_started: (o) => ['Printing started for ' + o.number, `Hi ${esc(o.name)}, we started printing your order.${statusLink(o)}`],
  order_ready: (o) => ['Your order ' + o.number + ' is ready', `Hi ${esc(o.name)}, your order is ready! We will email pickup details next. Payment is in person at pickup: <b>$${(o.total_cents / 100).toFixed(2)}</b>.${statusLink(o)}`],
  pickup_info: (o, x) => ['Pickup details for ' + o.number, `Hi ${esc(o.name)}, here is how pickup works:<p>${esc(x.details || getSetting('pickup_info'))}</p><p>Payment: ${esc(getSetting('payment_info'))}</p>${statusLink(o)}`],
  order_completed: (o) => ['Order ' + o.number + ' completed', `Hi ${esc(o.name)}, your order is complete. Thank you! If you enjoy your print, a review (with a photo) helps others a lot.`],
  delay_notice: (o, x) => ['Update on your order ' + o.number, `Hi ${esc(o.name)}, your order is taking a little longer than expected. ${esc(x.reason || '')} Thanks for your patience — we are on it.${statusLink(o)}`],
  vacation_notice: (o) => ['Isaiah 3D is paused — order ' + o.number, `Hi ${esc(o.name)}, ${esc(getSetting('pause_message'))} Your order keeps its original date, and the clock resumes automatically when we are back. Orders may take longer than usual.${statusLink(o)}`],
  maintenance_notice: (o, x) => ['Maintenance notice — order ' + o.number, `Hi ${esc(o.name)}, ${esc(x.reason || 'We are doing some maintenance, so your order may take a little longer.')}${statusLink(o)}`],
  cancel_received: (o) => ['Cancellation request received — ' + o.number, `Hi ${esc(o.name)}, we received your request to cancel. We will let you know soon.`],
  cancel_approved: (o) => ['Order ' + o.number + ' cancelled', `Hi ${esc(o.name)}, your order was cancelled as requested. Nothing is owed.`],
  cancel_rejected: (o, x) => ['Cancellation request for ' + o.number, `Hi ${esc(o.name)}, we could not cancel this order because printing already started. ${esc(x.reason || '')}`],
  pickup_question: (o, x) => ['Where should we meet for ' + o.number + '?', `Hi ${esc(o.name)}, ${esc(x.message || 'Where would be a good public place and time for you to pick up your order? (Please do not send a home address.)')}${statusLink(o)}`],
  custom: (o, x) => [x.subject || 'About your order ' + o.number, `<p>${esc(x.message || '').replace(/\n/g, '<br>')}</p>${statusLink(o)}`],
};

function orderMail(kind, o, extra = {}) {
  const t = TEMPLATES[kind]; if (!t) throw new Error('Unknown email type');
  const [subject, body] = t(o, extra);
  return sendMail({ to: o.email, subject, html: wrap(subject, body), kind });
}
const notifyAdmin = (subject, text) => { const to = getSetting('admin_notify_email'); return sendMail({ to, subject: `[Isaiah 3D] ${subject}`, html: wrap(subject, `<p>${esc(text)}</p><p><a style="color:#7df9ff" href="${BASE_URL()}/#/admin/orders">Open the Admin Panel</a></p>`), kind: 'admin_alert' }); };

module.exports = { sendMail, orderMail, notifyAdmin, configured, BASE_URL, TEMPLATES, esc };
