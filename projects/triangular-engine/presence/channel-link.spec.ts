import { ChannelLink, SILENT_AFTER_MS, type LinkRole } from './channel-link';

describe('ChannelLink', () => {
  let now = 0;
  let open: ChannelLink<string, string>[] = [];
  let room = '';
  beforeEach(() => {
    now = 10_000;
    open = [];
    room = Math.random().toString(36);
  });
  afterEach(() => open.forEach(end => end.close()));

  function join(role: LinkRole) {
    const link = new ChannelLink<string, string>(room, role, () => now);
    const got: string[] = [];
    link.receive = message => got.push(message);
    open.push(link);
    return { link, got };
  }

  async function settle(): Promise<void> {
    for (let i = 0; i < 3; i++) await new Promise(resolve => setTimeout(resolve, 15));
  }

  async function connect(host: ReturnType<typeof join>, guest: ReturnType<typeof join>): Promise<void> {
    host.link.send('world');
    await settle();
    guest.link.send('controls');
    await settle();
    host.link.send('world');
    await settle();
  }

  it('connects a host and a guest', async () => {
    const host = join('host');
    const guest = join('guest');
    expect(host.link.state).toBe('waiting');
    await connect(host, guest);
    expect(host.link.state).toBe('connected');
    expect(guest.link.state).toBe('connected');
    expect(guest.got).toEqual(['world', 'world']);
    expect(host.got).toEqual(['controls']);
  });

  it('keeps a second guest out until the first one leaves', async () => {
    const host = join('host');
    const first = join('guest');
    await connect(host, first);
    const second = join('guest');
    host.link.send('private');
    await settle();
    second.link.send('steal');
    await settle();
    expect(second.link.state).toBe('busy');
    expect(second.got).toEqual([]);
    expect(host.got).not.toContain('steal');

    first.link.close();
    await settle();
    expect(host.link.state).toBe('waiting');
    await connect(host, second);
    expect(second.link.state).toBe('connected');
  });

  it('keeps a second host from taking over the guest', async () => {
    const host = join('host');
    const guest = join('guest');
    await connect(host, guest);
    const copy = join('host');
    copy.link.send('other world');
    guest.link.send('controls');
    await settle();
    expect(guest.got).not.toContain('other world');
    expect(copy.link.state).toBe('busy');
  });

  it('notices silence, then lets the same partner return', async () => {
    const host = join('host');
    const guest = join('guest');
    await connect(host, guest);
    now += SILENT_AFTER_MS;
    expect(host.link.state).toBe('waiting');
    await connect(host, guest);
    expect(host.link.state).toBe('connected');
    expect(guest.link.state).toBe('connected');
  });
});
