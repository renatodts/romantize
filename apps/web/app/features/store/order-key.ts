/** The order's key is after the `#`, a part of the address that browsers never send to a server. */
export const readKey = () => ({ "x-order-key": window.location.hash.slice(1) });
