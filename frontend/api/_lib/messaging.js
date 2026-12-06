// Email via EmailJS REST API, SMS via generic gateway
export async function sendEmail(to, subject, text) {
  if (!to) throw new Error("No email address on the organisation record");
  
  const SERVICE_ID = process.env.EMAILJS_SERVICE_ID;
  const TEMPLATE_ID = process.env.EMAILJS_TEMPLATE_ID;
  const PUBLIC_KEY = process.env.EMAILJS_PUBLIC_KEY;

  if (!SERVICE_ID || !TEMPLATE_ID || !PUBLIC_KEY) {
    throw new Error("EmailJS keys are missing in .env");
  }

  const response = await fetch("https://api.emailjs.com/api/v1.0/email/send", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      service_id: SERVICE_ID,
      template_id: TEMPLATE_ID,
      user_id: PUBLIC_KEY,
      template_params: {
        to_email: to,
        subject: subject,
        message: text
      }
    })
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`EmailJS failed: ${err}`);
  }
}

// SMS (You can keep this mocked, or use Twilio if you have it)
export async function sendSms(to, message) {
  if (!to) throw new Error("No phone number on the organisation record");
  const { SMS_API_URL, SMS_API_KEY } = process.env;
  
  // If you don't have real SMS keys, just throw an error silently.
  if (!SMS_API_URL) throw new Error("SMS_API_URL not set");
  
  const res = await fetch(SMS_API_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${SMS_API_KEY}` },
    body: JSON.stringify({ to, message }),
  });
  if (!res.ok) throw new Error(`SMS gateway returned ${res.status}`);
}