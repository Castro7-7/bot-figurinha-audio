// Sessão do WhatsApp guardada no MongoDB (grátis no Atlas), pra não perder o
// pareamento quando a hospedagem gratuita reinicia o bot.
import { MongoClient } from 'mongodb';
import { BufferJSON, initAuthCreds, proto } from '@whiskeysockets/baileys';

export async function useMongoAuthState(uri) {
  const client = new MongoClient(uri);
  await client.connect();
  const col = client.db('bot-figurinha').collection('auth');

  const read = async (id) => {
    const doc = await col.findOne({ _id: id });
    return doc ? JSON.parse(doc.value, BufferJSON.reviver) : null;
  };
  const write = async (id, value) => {
    await col.updateOne(
      { _id: id },
      { $set: { value: JSON.stringify(value, BufferJSON.replacer) } },
      { upsert: true },
    );
  };
  const remove = async (id) => { await col.deleteOne({ _id: id }); };

  const creds = (await read('creds')) || initAuthCreds();

  const state = {
    creds,
    keys: {
      get: async (type, ids) => {
        const data = {};
        await Promise.all(ids.map(async (id) => {
          let value = await read(`${type}-${id}`);
          if (type === 'app-state-sync-key' && value) {
            value = proto.Message.AppStateSyncKeyData.fromObject(value);
          }
          data[id] = value;
        }));
        return data;
      },
      set: async (data) => {
        const tasks = [];
        for (const type in data) {
          for (const id in data[type]) {
            const value = data[type][id];
            const key = `${type}-${id}`;
            tasks.push(value ? write(key, value) : remove(key));
          }
        }
        await Promise.all(tasks);
      },
    },
  };

  const saveCreds = async () => write('creds', creds);
  return { state, saveCreds };
}
