export type TConnectionAction =
  'request' | 'accept' | 'remove' | 'block' | 'unblock';
export interface IConnections {
  incoming: string[];
  outgoing: string[];
  friends: string[];
}
