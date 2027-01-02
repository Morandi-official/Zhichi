// Build the isolated network worker into the standalone Node release. No
// npm install, compiler, executable download or writable JS path on the host.
import {build} from 'esbuild'
import {builtinModules} from 'node:module'
import assert from 'node:assert/strict'

export async function raceWorker(root){
 const out=await build({absWorkingDir:root,entryPoints:['server/drift-worker.mjs'],
   write:false,bundle:true,platform:'node',format:'cjs',target:'node22',
   minify:true,charset:'utf8',legalComments:'inline',metafile:true})
 const external=Object.values(out.metafile.outputs)[0].imports
 assert(external.every(x=>builtinModules.includes(x.path.replace(/^node:/,''))),
   'The racing worker must be self contained')
 return JSON.stringify(out.outputFiles[0].text)
}
