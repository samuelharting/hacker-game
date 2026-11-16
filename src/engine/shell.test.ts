import { describe, expect, it } from 'vitest';
import { fromB64, hashGuess, md5, runPipeline, sql, toB64, tokenize, type ShellCtx } from './shell';

const ctx = (): ShellCtx => ({
  cwd: '/home/n0body',
  fs: {
    '/home/n0body/scores.log': { content: 'ana 900\nbo 120\nana 300\nKING 99999\nbo 50\nKING 88888' },
    '/home/n0body/key.b64': { content: toB64('stream_key=deadbeef') },
    '/home/n0body/wordlists/small.txt': { content: 'password\nletmein\nsummer2026' },
    '/opt/manual.pdf': { content: '%PDF\x00\x01\x02default login: admin / luma1234\x00\x03', kind: 'pdf' },
    '/cap/booth.pcap': {
      content: '', kind: 'pcap',
      packets: [
        { n: 1, time: '0.000', src: '10.0.9.5', dst: '10.0.9.20', proto: 'TCP', info: 'SYN', stream: 0 },
        { n: 2, time: '0.102', src: '10.0.9.5', dst: '10.0.9.20', proto: 'LUMANET', info: 'USER tech', stream: 0, payload: 'USER tech' },
        { n: 3, time: '0.204', src: '10.0.9.5', dst: '10.0.9.20', proto: 'LUMANET', info: 'PASS ****', stream: 0, payload: 'PASS Dr0p!t' },
      ],
    },
  },
  tables: { scores: [{ id: 1, player: 'ana', score: 900, hour: 14 }, { id: 2, player: 'KING', score: 99999, hour: 3 }, { id: 3, player: 'bo', score: 120, hour: 22 }] },
});

describe('fake shell toolkit', () => {
  it('tokenizes quotes and pipes', () => {
    expect(tokenize(`grep -i "king of" f | sort`)).toEqual([['grep', '-i', 'king of', 'f'], ['sort']]);
  });
  it('grep | sort | uniq -c counts players', () => {
    const r = runPipeline("awk '{print $1}' scores.log | sort | uniq -c | sort -nr", ctx());
    expect(r.ok).toBe(true);
    expect(r.out.split('\n')[0].trim()).toMatch(/^2 /);
  });
  it('uniq without sort miscounts (adjacent only)', () => {
    const r = runPipeline("awk '{print $1}' scores.log | uniq -c", ctx());
    expect(r.out.split('\n').length).toBe(6);
  });
  it('grep -c, -v, -i', () => {
    expect(runPipeline('grep -c KING scores.log', ctx()).out).toBe('2');
    expect(runPipeline('grep -ci king scores.log', ctx()).out).toBe('2');
    expect(runPipeline('grep -v KING scores.log | wc -l', ctx()).out).toBe('4');
  });
  it('base64 -d decodes, base64 alone encodes', () => {
    expect(runPipeline('base64 -d key.b64', ctx()).out).toBe('stream_key=deadbeef');
    expect(fromB64(toB64('hi there!'))).toBe('hi there!');
  });
  it('xxd -r -p decodes hex', () => {
    expect(runPipeline('echo 6869 | xxd -r -p', ctx()).out).toBe('hi');
  });
  it('strings pulls printable runs out of a binary', () => {
    expect(runPipeline('strings /opt/manual.pdf | grep login', ctx()).out).toContain('admin / luma1234');
  });
  it('find -name globs', () => {
    expect(runPipeline("find / -name '*.pdf'", ctx()).out).toBe('/opt/manual.pdf');
  });
  it('pcap read + follow', () => {
    expect(runPipeline('pcap read /cap/booth.pcap', ctx()).out).toContain('LUMANET');
    expect(runPipeline('pcap follow /cap/booth.pcap 0', ctx()).out).toContain('PASS Dr0p!t');
  });
  it('sql where / order / group', () => {
    const t = ctx().tables!;
    expect(sql('SELECT player FROM scores WHERE hour < 10 OR hour > 22', t).out).toContain('KING');
    expect(sql('select player, score from scores order by score desc limit 1', t).out).toContain('99999');
    expect(sql('SELECT player, count(*) FROM scores GROUP BY player', t).out).toContain('(3 rows)');
    expect(sql('DROP TABLE scores', t).ok).toBe(false);
  });
  it('md5 + hashid + crack', () => {
    expect(md5('password')).toBe('5f4dcc3b5aa765d61d8327deb882cf99');
    expect(hashGuess(md5('x'))[0]).toBe('MD5');
    expect(runPipeline(`crack ${md5('letmein')} wordlists/small.txt`, ctx()).out).toContain(': letmein');
  });
  it('ls -la shows perms', () => {
    expect(runPipeline('ls -la', ctx()).out).toContain('-rw-r--r--');
  });
});
