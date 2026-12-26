// Launch only an already trusted application bundle, in a disposable directory.
// Never inherit its production TLS or database settings.
'use strict';
const net = require('node:net');
const listen = net.Server.prototype.listen;
net.Server.prototype.listen = function (port, address, callback) {
  if (address !== '127.0.0.1' || typeof callback !== 'function') {
    throw new Error('Expected a local test listener');
  }
  return listen.call(this, 0, '127.0.0.1', callback);
};
net.Socket.prototype.connect = function () {
  throw new Error('Server outbound connections disabled');
};
require(process.argv[2]);
