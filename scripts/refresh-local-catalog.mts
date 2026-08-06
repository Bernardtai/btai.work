/**
 * Local-only: refresh published catalog from seed via ensureCatalogBootstrapped
 * (dev version-mismatch auto-refresh). Does not touch remote D1.
 */
import { getPlatformProxy } from 'wrangler';
import {
  ensureCatalogBootstrapped,
  getPublishedCatalog,
} from '../worker/src/catalog/store.ts';

async function main() {
  const proxy = await getPlatformProxy({ configPath: './wrangler.jsonc' });
  try {
    const env = proxy.env as { DB: D1Database };
    const boot = await ensureCatalogBootstrapped(env.DB, { environment: 'development' });
    console.log('boot', JSON.stringify(boot));
    const pub = await getPublishedCatalog(env.DB, { environment: 'development' });
    const qa = pub.payload.workers.find(
      (w) => w.id === 'quality_inspector.junior.deepseek-v4-flash',
    );
    const asm = pub.payload.workers.find((w) => w.id === 'document_assembler.utility.local');
    const des = pub.payload.workers.find(
      (w) => w.id === 'graphic_designer.junior.seedream-5.0-lite',
    );
    const ani = pub.payload.workers.find((w) => w.id === 'animator.mid.seedance-2.0-fast');
    console.log('version', pub.catalog_version);
    console.log('qa_role', qa?.role_title);
    console.log('qa_tags', (qa?.search_tags ?? []).join(','));
    console.log('asm_desc', asm?.description?.slice(0, 120));
    console.log('asm_embed', asm?.config_defaults?.embed_images);
    console.log('des_io', JSON.stringify(des?.io_contract));
    console.log('des_bind', (des?.bindings ?? []).map((b) => b.provider).join(','));
    console.log('ani_io', JSON.stringify(ani?.io_contract));
    console.log('ani_bind', (ani?.bindings ?? []).map((b) => b.provider).join(','));
    if (!pub.catalog_version.includes('orchestration-v2')) {
      process.exitCode = 2;
      console.error('FAIL: expected orchestration-v2 catalog');
    }
    if (qa?.role_title === '初級文員') {
      process.exitCode = 2;
      console.error('FAIL: quality_inspector still titled 初級文員');
    }
  } finally {
    await proxy.dispose();
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
