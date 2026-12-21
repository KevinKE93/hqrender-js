import { execFileSync } from 'node:child_process';
import { posix } from 'node:path';
import { build } from 'esbuild';

// Pin the fixtures, encoder and decoder as well. Both renderers consume the
// same immutable geometry, independent of later changes to the example files.
const baseline = 'v0.1.0-alpha.6';
const git = (...args) => execFileSync('git',args,{encoding:'utf8'});
const commit = git('rev-parse','--verify',baseline+'^{commit}').trim();
const reference = {
  name:'tagged-source',
  setup(builder) {
    builder.onResolve({filter:/^\./},({path,importer})=>({
      namespace:'tagged', path:posix.join(posix.dirname(importer),path)
    }));
    builder.onLoad({filter:/.*/,namespace:'tagged'},({path})=>({
      contents:git('show',commit+':'+path)
    }));
  }
};
export { reference, baseline, commit };

export async function previousRenderer() {
  const out=await build({stdin:{resolveDir:process.cwd(),contents:
    "import { createStudio } from './src/index.js'; window.previous=createStudio;"},
    plugins:[reference],write:false,bundle:true,minify:true,target:'es2022'});
  return out.outputFiles[0].text;
}

export { summarize } from './statistics.mjs';
