import { describe, expect, it } from 'vitest';
import { loginAs } from './helpers/agent';
import { makeAdmin, makeCategory, makeColumnist, makeMedia, makeNews } from './factories';

// A columnist's news may go out unsigned ("Sem assinatura"), as the admin's
// can. A column always keeps its columnist.

async function columnist() {
  const { user, author } = await makeColumnist();
  const { client } = await loginAs(user.email);
  const category = await makeCategory();
  return { user, author, client, category };
}

describe('notícia sem assinatura (colunista)', () => {
  it('cria notícia sem assinatura e ela continua em Meus textos', async () => {
    const { client, category } = await columnist();

    const created = await client
      .post('/api/columnist/posts')
      .send({ type: 'news', title: 'Notícia sem nome', categoryId: category.id, authorId: null })
      .expect(201);
    const post = created.body.data.post;
    expect(post.authorId).toBeNull();
    expect(post.bylineName).toBeNull();

    const list = await client.get('/api/columnist/posts').expect(200);
    expect(list.body.data.items.map((p: { id: string }) => p.id)).toContain(post.id);
    await client.get(`/api/columnist/posts/${post.id}`).expect(200);
    await client.patch(`/api/columnist/posts/${post.id}`).send({ title: 'Outro título' }).expect(200);
  });

  it('sem authorId continua assinando com o próprio autor', async () => {
    const { client, author, category } = await columnist();
    const created = await client
      .post('/api/columnist/posts')
      .send({ type: 'news', title: 'Assinada', categoryId: category.id })
      .expect(201);
    expect(created.body.data.post.authorId).toBe(author.id);
  });

  it('tira e devolve a assinatura de uma notícia em rascunho', async () => {
    const { client, author, category } = await columnist();
    const created = await client
      .post('/api/columnist/posts')
      .send({ type: 'news', title: 'Vai e volta', categoryId: category.id })
      .expect(201);
    const id = created.body.data.post.id;

    const unsigned = await client.patch(`/api/columnist/posts/${id}`).send({ authorId: null }).expect(200);
    expect(unsigned.body.data.post.authorId).toBeNull();

    const signed = await client.patch(`/api/columnist/posts/${id}`).send({ authorId: author.id }).expect(200);
    expect(signed.body.data.post.authorId).toBe(author.id);
  });

  it('envia para revisão e o ADM vê a notícia sem assinatura', async () => {
    const { client, user, category } = await columnist();
    const created = await client
      .post('/api/columnist/posts')
      .send({ type: 'news', title: 'Para revisão', categoryId: category.id, authorId: null })
      .expect(201);
    const id = created.body.data.post.id;
    const cover = await makeMedia(user.id);
    await client.patch(`/api/columnist/posts/${id}`).send({ coverId: cover.id, coverAlt: 'Capa', excerpt: 'Resumo.', content: '<p>Texto.</p>' }).expect(200);

    const submitted = await client.post(`/api/columnist/posts/${id}/submit`).expect(200);
    expect(submitted.body.data.post.status).toBe('pending');

    const admin = (await loginAs((await makeAdmin()).email)).client;
    const published = await admin.post(`/api/admin/posts/${id}/publish`).expect(200);
    expect(published.body.data.post.authorId).toBeNull();
  });

  it('coluna nunca fica sem assinatura', async () => {
    const { client, author } = await columnist();
    // null on a column keeps the old meaning: the first author.
    const created = await client.post('/api/columnist/posts').send({ type: 'column', title: 'Coluna', authorId: null }).expect(201);
    expect(created.body.data.post.authorId).toBe(author.id);
    await client.patch(`/api/columnist/posts/${created.body.data.post.id}`).send({ authorId: null }).expect(403);
  });

  it('notícia sem assinatura do ADM não aparece para o colunista', async () => {
    const { client, category } = await columnist();
    const admin = await makeAdmin();
    const news = await makeNews({ authorId: null as unknown as string, createdById: admin.id, categoryId: category.id }, { status: 'draft' });

    const list = await client.get('/api/columnist/posts').expect(200);
    expect(list.body.data.items.map((p: { id: string }) => p.id)).not.toContain(news.id);
    await client.get(`/api/columnist/posts/${news.id}`).expect(403);
    await client.patch(`/api/columnist/posts/${news.id}`).send({ title: 'Título alheio' }).expect(403);
  });

  it('notícia sem assinatura de um colunista não aparece para outro', async () => {
    const { client, category } = await columnist();
    const created = await client
      .post('/api/columnist/posts')
      .send({ type: 'news', title: 'Minha', categoryId: category.id, authorId: null })
      .expect(201);
    const other = await columnist();
    await other.client.get(`/api/columnist/posts/${created.body.data.post.id}`).expect(403);
    const list = await other.client.get('/api/columnist/posts').expect(200);
    expect(list.body.data.items).toHaveLength(0);
  });
});
