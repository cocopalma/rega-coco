// v293: lerPaginas lê todas as páginas (servidor limita a 1000 linhas por pedido)
import fs from 'fs';
const src = fs.readFileSync('/home/claude/rega-coco/app.js', 'utf8');
const m = src.match(/async function lerPaginas[\s\S]*?\n}\n/);
const lerPaginas = eval('(' + m[0].replace('async function lerPaginas', 'async function') + ')');
const total = 1900; const pedidos = [];
const q = async (de, ate) => { pedidos.push([de, ate]); const fim = Math.min(ate, de + 999, total - 1); const d = []; for (let i = de; i <= fim; i++) d.push({ id: i }); return { data: d, error: null }; };
const r = await lerPaginas(q);
if (r.data.length !== 1900 || new Set(r.data.map((x) => x.id)).size !== 1900) throw new Error('falhou: ' + r.data.length);
const r2 = await lerPaginas(async () => ({ data: null, error: { message: 'x' } }));
if (!r2.error) throw new Error('erro não passou');
const r3 = await lerPaginas(async (de) => ({ data: de === 0 ? Array(1000).fill({}) : [], error: null }));
if (r3.data.length !== 1000) throw new Error('página vazia');
console.log('OK v293', pedidos.length, 'pedidos');
