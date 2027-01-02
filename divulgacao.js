// Divulgação paga via SyncPay
let token = null, tokenExpira = 0;
async function getToken() {
  if (token && Date.now() < tokenExpira) return token;
  const r = await fetch('https://api.syncpayments.com.br/api/partner/v1/auth-token', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ client_id: process.env.SYNCPAY_CLIENT_ID, client_secret: process.env.SYNCPAY_CLIENT_SECRET }),
  });
  const d = await r.json().catch(() => ({}));
  if (!d.access_token) throw new Error('SyncPay auth falhou: ' + r.status);
  token = d.access_token; tokenExpira = Date.now() + 50 * 60 * 1000;
  return token;
}
export async function criarPix(valor, descricao) {
  const t = await getToken();
  const r = await fetch('https://api.syncpayments.com.br/api/partner/v1/cash-in', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: 'Bearer ' + t },
    body: JSON.stringify({ amount: valor, description: descricao, client: { name: 'Cliente DN BOT', email: 'cliente@dncastrolab.com', document: '52998224725' } }),
  });
  const d = await r.json().catch(() => ({}));
  if (!d.pix_code && !d.identifier) throw new Error('SyncPay pix falhou: ' + r.status + ' ' + JSON.stringify(d).slice(0, 200));
  return d;
}
export const PACOTES = { 200: 10, 300: 15, 400: 19, 1000: 30 };
