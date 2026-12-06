import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

const repository = process.env.GITHUB_REPOSITORY ?? 'draexx/draexx.github.io';
const branch = process.env.GITHUB_REF_NAME ?? 'master';
const siteUrl = process.env.SITE_URL ?? 'https://pedrocarranza.com';
const rawBase = `https://raw.githubusercontent.com/${repository}/${branch}/src/content/blog`;
const contentRoot = path.resolve('src/content/blog');
const outputRoot = path.resolve('devto_dist');

await rm(outputRoot, { recursive: true, force: true });
await mkdir(outputRoot, { recursive: true });

function splitFrontmatter(markdown) {
  if (!markdown.startsWith('---\n')) {
    throw new Error('Article must start with YAML frontmatter.');
  }

  const end = markdown.indexOf('\n---\n', 4);
  if (end === -1) {
    throw new Error('Article frontmatter is not closed.');
  }

  return {
    frontmatter: markdown.slice(4, end),
    body: markdown.slice(end + 5),
  };
}

function parseSimpleFrontmatter(frontmatter) {
  const fields = new Map();
  const lines = frontmatter.split('\n');

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const match = line.match(/^([A-Za-z_][\w-]*):(?:\s*(.*))?$/);
    if (!match) continue;

    const key = match[1];
    let value = (match[2] ?? '').trim();
    if (value === '>-') {
      const block = [];
      index += 1;
      while (index < lines.length && (/^\s/.test(lines[index]) || lines[index] === '')) {
        block.push(lines[index].replace(/^\s{2}/, ''));
        index += 1;
      }
      index -= 1;
      value = block.filter(Boolean).join(' ');
    }
    fields.set(key, value);
  }

  return fields;
}

function unquote(value) {
  if (!value) return '';
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1);
  }
  return value;
}

function parseTags(value) {
  if (!value) return [];
  const content = value.replace(/^\[/, '').replace(/\]$/, '');
  return content
    .split(',')
    .map((tag) => unquote(tag.trim()))
    .filter(Boolean)
    .slice(0, 4);
}

for (const entry of await readdir(contentRoot, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;

  const slug = entry.name;
  const articlePath = path.join(contentRoot, slug, 'index.md');
  const markdown = await readFile(articlePath, 'utf8');
  const { frontmatter, body } = splitFrontmatter(markdown);
  const fields = parseSimpleFrontmatter(frontmatter);
  const title = unquote(fields.get('title'));
  const description = unquote(fields.get('description'));
  const cover = unquote(fields.get('cover_image'));
  const tags = parseTags(fields.get('tags'));

  if (!title || !description || !cover) {
    throw new Error(`${slug} is missing title, description, or cover_image.`);
  }

  const assetBase = `${rawBase}/${slug}`;
  const coverUrl = `${assetBase}/${cover.replace(/^\.\//, '')}`;
  const content = body.replace(
    /!\[([^\]]*)\]\(\.\/([^)]+)\)/g,
    (_match, alt, file) => `![${alt}](${assetBase}/${file})`,
  );
  const output = [
    '---',
    `title: ${JSON.stringify(title)}`,
    `description: ${JSON.stringify(description)}`,
    `canonical_url: ${siteUrl}/blog/${slug}/`,
    `cover_image: ${coverUrl}`,
    `tags: ${tags.join(', ')}`,
    'published: false',
    '---',
    '',
    content.trimStart(),
  ].join('\n');

  await writeFile(path.join(outputRoot, `${slug}.md`), output);
}
