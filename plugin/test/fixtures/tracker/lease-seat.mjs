/* The lease-seat door every lease writer asks before it reads its holder (forge ISS-2410), served by
   the fake tracker and kept out of `state.calls`: it is asked once per process naming no run, which a
   case about the calls a verb makes does not read. `state.seat` is core's answer, unset the 404 of a
   core older than the door, `state.seatRefused` a refusal of another kind; `state.seatAsked` counts
   the asks. */
const LEASE_SEAT = /^\/api\/projects\/[^/]+\/lease-seat$/u;

export const seatServed = (state, path, response) => {
  if (!LEASE_SEAT.test(path)) return false;
  state.seatAsked = (state.seatAsked ?? 0) + 1;
  if (state.seatRefused) {
    response.writeHead(state.seatRefused.status, { "Content-Type": "application/json" });
    response.end(JSON.stringify(state.seatRefused.body));
    return true;
  }
  response.writeHead(state.seat ? 200 : 404, { "Content-Type": "application/json" });
  response.end(JSON.stringify(state.seat ?? { code: "NOT_FOUND", message: `Not Found: GET ${path}` }));
  return true;
};
