// Arquivo PÚBLICO de configuração: somente endereços e sitekey do Turnstile.
// NUNCA colocar secrets, tokens privados, dados pessoais ou credenciais aqui.
// Preencher após implantar o Cloudflare Worker e criar o Turnstile.
window.PORTAL_CONFIG = Object.freeze({
  apiBase: 'https://joao-assink-protocolos.fresuni-social.workers.dev',
  turnstileSiteKey: '0x4AAAAAAGWF-DpENXhEJF9a',
  // Habilitar somente após concluir o aviso de privacidade e testes.
  privacyReady: false,
  // Ativar somente depois dos gatilhos e e-mails do Google Apps Script funcionarem.
  emailIntakeEnabled: false,
  googleFormUrl: 'https://docs.google.com/forms/d/e/1FAIpQLSeutZdSqVwU8gfnqKWFVvTNx9V-o_G3PCDq1JSM5NU8u4s5-g/viewform'
});
