// Simulate a service that permits IPv4/IPv6/Unix sockets but cannot call
// getifaddrs via netlink. Fail if the bundled worker relies on enumeration.
// Only this test process and the workers it creates see this override.
import {fileURLToPath} from 'node:url'
import {raceWorker} from '../tools/drift-worker.mjs'
const root=fileURLToPath(new URL('../',import.meta.url))
const worker=JSON.parse(await raceWorker(root))
const block=`require('node:os').networkInterfaces=()=>{
 throw Object.assign(Error('getifaddrs unavailable'),{
   code:'ERR_SYSTEM_ERROR',syscall:'uv_interface_addresses'
 })
};`
try{
 globalThis.__ZHICHI_DRIFT_WORKER__=block+worker
 await import('./drift-udp.mjs')
 console.log('PASS packaged UDP worker with interface enumeration disabled')
}finally{
 delete globalThis.__ZHICHI_DRIFT_WORKER__
}
