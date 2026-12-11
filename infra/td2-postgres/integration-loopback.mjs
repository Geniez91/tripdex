import { Socket } from 'node:net';

const connect = Socket.prototype.connect;
Socket.prototype.connect = function (...args) {
  const first = Array.isArray(args[0]) ? args[0][0] : args[0];
  const host = typeof first === 'object' && first !== null ? first.host : args[1];
  if (host !== '127.0.0.1') throw new Error('TD2_INTEGRATION_NON_LOOPBACK_CONNECTION');
  return connect.apply(this, args);
};
