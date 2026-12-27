// Keep all local synthetic tests on loopback, including listeners that
// normally bind all interfaces in the private production namespace.
const {Server,Socket}=require('node:net');
const listen=Server.prototype.listen;
Server.prototype.listen=function(port,host,...rest){
 if(host==='0.0.0.0') host='127.0.0.1';
 if(port===443)port=0;
 return listen.call(this,port,host,...rest)
};
const connect=Socket.prototype.connect;
Socket.prototype.connect=function(...args){
 const arg=Array.isArray(args[0])?args[0][0]:args[0];
 const host=typeof arg==='object'?arg.host:args[1];
 if(host&&typeof host==='string'&&!['localhost','127.0.0.1','::1'].includes(host))throw Error('loopback only');
 return connect.apply(this,args)
};
// The synthetic loopback harness models PrivateNetwork=yes. Production never
// loads this file. The hooks above force all listeners and peers to loopback.
const os=require('node:os'),interfaces=os.networkInterfaces();
os.networkInterfaces=()=>Object.fromEntries(Object.entries(interfaces).map(([k,v])=>[k,v.filter(a=>a.internal)]));
