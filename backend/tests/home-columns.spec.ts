import { describe, expect, it } from 'vitest';
import { agent } from './helpers/agent';
import { makeColumn, makeColumnist } from './factories';

// The home's "Opinião" panel: the newest column of each of the six
// columnists who published most recently, never the same columnist twice.
describe('opinião na página inicial', () => {
  it('mostra uma coluna por colunista, dos 6 que publicaram por último', async () => {
    const day = (n: number) => new Date(Date.UTC(2026, 0, n));
    const columnists = await Promise.all(
      Array.from({ length: 7 }, (_, i) => makeColumnist({ name: `Colunista ${i + 1}` })),
    );

    // Colunista 1 publishes a lot: three columns, the newest of all on day 20.
    const [first, ...others] = columnists;
    if (!first) throw new Error('no columnist');
    const ref1 = { authorId: first.author.id, createdById: first.user.id };
    await makeColumn(ref1, { status: 'published', title: 'C1 antiga', publishedAt: day(1) });
    await makeColumn(ref1, { status: 'published', title: 'C1 meio', publishedAt: day(15) });
    await makeColumn(ref1, { status: 'published', title: 'C1 nova', publishedAt: day(20) });
    await makeColumn(ref1, { status: 'draft', title: 'C1 rascunho' });

    // Colunistas 2..7 publish one each, on days 2..7: Colunista 2 is the oldest.
    for (const [index, { user, author }] of others.entries()) {
      await makeColumn(
        { authorId: author.id, createdById: user.id },
        { status: 'published', title: `C${index + 2}`, publishedAt: day(index + 2) },
      );
    }

    const res = await agent().get('/api/home').expect(200);
    const columns: { title: string; author: { id: string } }[] = res.body.data.latestColumns;

    expect(columns.map((post) => post.title)).toEqual(['C1 nova', 'C7', 'C6', 'C5', 'C4', 'C3']);
    expect(new Set(columns.map((post) => post.author.id)).size).toBe(6);
  });
});
