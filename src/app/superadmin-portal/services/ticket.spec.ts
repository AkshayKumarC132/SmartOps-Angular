import type { Ticket } from './ticket';

describe('Ticket', () => {
  it('should support a Ticket value', () => {
    const ticket = {} as Ticket;
    expect(ticket).toBeTruthy();
  });
});
