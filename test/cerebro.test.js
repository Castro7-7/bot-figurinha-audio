import test from 'node:test';
import assert from 'node:assert';
import http from 'node:http';
import * as c from '../cerebro.js';

test('API, eventos, privacidade, cache e página', async () => {
  let consultas = 0;
  c.setCerebroDados(async () => { consultas++; return { pessoas: 1, grupos: 1,
    nos: [{ nome: 'Ana', xp: 10, moedas: 2, rei: true, grupo: '123-456@g.us' }],
    nomesGrupos: [{ id: '123-456@g.us', nome: 'Teste', membros: 3 }] }; });
  const srv = http.createServer((q, s) => { if (!c.handleCerebroHttp(q, s)) { s.writeHead(404); s.end(); } });
  await new Promise((ok) => srv.listen(0, ok));
  const base = 'http://127.0.0.1:' + srv.address().port;
  const ler = async () => (await fetch(base + '/cerebro/dados?desde=0')).text();
  c.registrar('recebida', '123-456@g.us'); c.registrar('memoria', '5511999998888@s.whatsapp.net');
  const sock = { sendMessage: async (j) => { if (j === 'x') throw new Error('falha'); return 1; } };
  c.instalarSensor(sock);
  await sock.sendMessage('123-456@g.us', { text: 'segredo' });
  await assert.rejects(sock.sendMessage('x', { text: 'a' }));
  const txt = await ler(); await ler(); const d = JSON.parse(txt);
  assert.strictEqual(consultas, 1);
  assert.doesNotMatch(txt, /@|5511999998888|segredo/);
  assert.deepStrictEqual(d.eventos.map((e) => e.tipo), ['recebida', 'memoria', 'resposta', 'erro']);
  assert.strictEqual(d.nos[0].g, 0);
  assert.strictEqual(d.estado, 'ERRO');
  const html = await (await fetch(base + '/cerebro')).text();
  new Function(html.split('<script>')[1].split('</script>')[0]);
  assert.strictEqual((await fetch(base + '/cerebrox')).status, 404);
  srv.close();
});
