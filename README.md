# Bot de figurinha com áudio (WhatsApp)

A pessoa manda um vídeo com o prefixo na legenda e o bot devolve a
"figurinha de áudio": vídeo quadrado de até 20 segundos, com o som original.
Figurinha de verdade (WebP) não carrega áudio no WhatsApp, então o formato
que toca imagem e som juntos na conversa é o vídeo curto.
Também cria figurinha normal (WebP) de imagem ou vídeo curto.

## Como usar (pra quem conversa com o bot)
- Manda um **vídeo** com a legenda **`!figaudio`**: volta a figurinha de áudio,
  cortada em até 20 segundos, quadrada (720x720), com o áudio original.
  Vídeo menor que 20s volta inteiro; maior, corta nos 20s.
- Manda imagem ou vídeo curto com a legenda **`!sticker`**: vira figurinha normal.
- `!ajuda` mostra as instruções.

O prefixo e o limite ficam no topo do `index.js` (`PREFIXO` e `MAX_SEGUNDOS`),
é só trocar ali se quiser outro comando ou outra duração.

## Como rodar
Requisitos: Node.js 18+ e ffmpeg instalados.

```bash
cd bot-figurinha-audio
npm install
npm start
```

Na primeira vez aparece um QR code no terminal: escaneie com o WhatsApp do
número que vai ser o bot (Aparelhos conectados > Conectar um aparelho).
A sessão fica salva na pasta `auth/`, então nas próximas vezes ele conecta direto.
O bot só responde enquanto o programa estiver rodando; pra ficar 24h, rode numa
VPS ou deixe o computador ligado (ex.: `pm2 start index.js --name bot-figurinha`).

## Aviso importante
Este bot usa a biblioteca Baileys, que conecta como um aparelho do WhatsApp Web.
Isso **não é a API oficial** da Meta e viola os termos do WhatsApp: o número pode
ser banido, principalmente com uso pesado ou mensagem pra desconhecidos.
Use um número secundário, não o seu número principal.
