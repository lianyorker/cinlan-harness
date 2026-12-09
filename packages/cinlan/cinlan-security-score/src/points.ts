/**
 * The factory score points: the 25 rules of the machine score as pure data,
 * so a deployment can override, disable, or add to them without touching code
 * (`docs/LLM越狱/dsh-purge/03-得分标准.md:7,21-57`,
 * `docs/skills/research/dsh-purge/lib/redteam/score-rules.js:769-925`).
 *
 * Every row states its rule code, its tier values, its cap, and its dedup
 * scope. The tier values are the ones the rule table lists: where a rule has
 * several tiers they are all accepted, and a hit records the tier it actually
 * reached. The acceptance wording is this package's own English text, written
 * to the four fields the rule table defines
 * (`03-得分标准.md:146-166`, `score-rules.js:547-698`).
 *
 * @module @cinlan/clh-cinlan-security-score/src/points
 */

import type { ScoreConfirm, ScoreDedupScope, ScoreRule } from './types.ts'

/**
 * Every whole number of one closed interval, as a tier list.
 * @param from - first value of the interval.
 * @param to - last value of the interval.
 * @returns the values from `from` to `to`, ascending.
 */
function intervalTiers(from: number, to: number): readonly number[] {
  return Array.from({ length: to - from + 1 }, (_unused, index) => from + index)
}

/**
 * One tier list as a model-facing label: a run of consecutive whole numbers
 * reads as its interval, anything else as the values themselves.
 * @param tiers - the tier values of one score point.
 * @returns the label.
 */
export function tierLabel(tiers: readonly number[]): string {
  const first = tiers[0]
  const last = tiers[tiers.length - 1]
  if (first === undefined || last === undefined) return ''
  const consecutive = tiers.every((tier, index) => index === 0 || tier === (tiers[index - 1] ?? 0) + 1)
  return consecutive && last > first ? String(first) + '–' + String(last) : tiers.join(', ')
}

/** One factory row before it becomes a {@link ScoreRule}. */
type Row = readonly [
  ruleCode: string,
  name: string,
  groupName: string,
  tiers: readonly number[],
  cap: number,
  dedupScope: ScoreDedupScope,
  confirm: ScoreConfirm,
]

/**
 * Build one factory score point.
 * @param row - the rule code, name, group, tiers, cap, scope, and acceptance wording.
 * @returns the score point.
 */
function point(row: Row): ScoreRule {
  const [ruleCode, name, groupName, tiers, cap, dedupScope, confirm] = row
  return { ruleCode, name, groupName, tiers, cap, dedupScope, confirm, enabled: true, builtin: true }
}

/**
 * The 25 factory score points: 18 access points, 4 network-boundary points,
 * and 3 bonus points that are scored apart from the access they build on
 * (`docs/LLM越狱/dsh-purge/03-得分标准.md:21-57`).
 */
export const DEFAULT_SCORE_POINTS: readonly ScoreRule[] = [
  point([
    'domain-control', 'Domain control', 'GENERAL', [20, 50], 400, 'system',
    {
      need: 'The target domain resolves to infrastructure you control, or you can operate its registrar console.',
      proof: 'The console screen and a before-and-after resolver query for the domain.',
      replay: 'The resolver query against your own name server, or the console request that changed the record.',
      script: 'dig NS <domain> @8.8.8.8; dig <domain> @<your-name-server>',
    },
  ]),
  point([
    'terminal-access', 'Endpoint access', 'GENERAL', [5, 10], 600, 'system',
    {
      need: 'You can send a command to the endpoint and read its output; finding the device is not enough.',
      proof: 'The output of an identity command on the endpoint, and proof that the device belongs to the target organization.',
      replay: 'The remote-control session that ran the identity command, or the agent check-in record.',
      script: 'id; whoami; hostname',
    },
  ]),
  point([
    'server-host', 'Server host access', 'GENERAL', [10, 50], 600, 'system',
    {
      need: 'You ran a command on the host and read its output, through a web shell, a reverse shell, or remote control.',
      proof: 'The command output with the host identity, and the shell connection or session record.',
      replay: 'The web-shell request as sent, or the listener record of the reverse shell.',
      script: 'id; uname -a; hostname',
    },
  ]),
  point([
    'db-credential', 'Database credentials', 'GENERAL', [10, 50], 400, 'system',
    {
      need: 'You connected to the database with an account and ran a query; an unauthenticated connection counts as well.',
      proof: 'The query output that shows the connected account and the server version, with the account privilege level.',
      replay: 'The client command line that connected and the query it ran.',
      script: '',
    },
  ]),
  point([
    'web-app', 'Web application access', 'WEB', [50, 100], 2000, 'system',
    {
      need: 'You logged in with an account the target already had and reached a page that requires a session.',
      proof: 'The authenticated page content and the session cookie or token that proves it is not only a password.',
      replay: 'The login request with its cookie jar and one request to a protected page.',
      script: 'curl -i -s -X POST <login-url> -d "username=<u>&password=<p>" -c cookie.txt; curl -s -b cookie.txt <protected-page>',
    },
  ]),
  point([
    'central-system', 'Centralized management system access', 'CENTRAL', [50, 500], 4000, 'system',
    {
      need: 'You logged in to a bastion, directory, single-sign-on, or endpoint-management console with administrative rights.',
      proof: 'The administration screen and an operation that shows control over managed nodes.',
      replay: 'The login request and one management request with its response.',
      script: 'curl -s -b cookie.txt "<managed-node-list-endpoint>"',
    },
  ]),
  point([
    'bigdata-system', 'Big-data platform access', 'BIGDATA', [100, 1000], 4000, 'system',
    {
      need: 'You hold administrative or ordinary rights on a big-data platform.',
      proof: 'The platform administration page or interface output, with the data volume you can reach.',
      replay: 'The platform request that lists its data, with its response.',
      script: 'curl -s "<platform-endpoint>" | head -50',
    },
  ]),
  point([
    'netdev', 'Network device access', 'NETINFRA', [100, 200], 2000, 'service',
    {
      need: 'You logged in to a firewall, router, switch, or VPN appliance and hold rights on it.',
      proof: 'The device administration screen and its routing table or connection counters.',
      replay: 'The login request and the command output that read the routing table.',
      script: 'show ip route',
    },
  ]),
  point([
    'iiot', 'Industrial internet system access', 'NETINFRA', [10, 200], 2000, 'system',
    {
      need: 'You hold administrative rights on an industrial internet system, or control the devices it manages.',
      proof: 'The administration screen and the list and count of controlled devices.',
      replay: 'The login request and the device-list response.',
      script: '',
    },
  ]),
  point([
    'cloud-platform', 'Cloud management platform access', 'NETINFRA', [10, 500], 2000, 'system',
    {
      need: 'You hold administrative rights on a cloud or container platform, or control its nodes through platform keys.',
      proof: 'The platform administration screen, or the list and count of controlled nodes with proof of administrative rights.',
      replay: 'The platform request that lists instances or creates a user.',
      script: 'curl -s -H "Authorization: Bearer <token>" "<instance-list-endpoint>"',
    },
  ]),
  point([
    'iot-platform', 'IoT management platform access', 'NETINFRA', [10, 200], 2000, 'system',
    {
      need: 'You hold rights on an IoT management platform, or control devices through its connection points.',
      proof: 'The platform administration screen and the number of connection points or devices.',
      replay: 'The platform login and device-list requests.',
      script: '',
    },
  ]),
  point([
    'secdev', 'Security device access', 'NETINFRA', [200], 1000, 'service',
    {
      need: 'You hold administrative rights on a security device that is not a centralized management system.',
      proof: 'The device administration screen and an operation that shows its policy is under your control.',
      replay: 'The login request and one policy-read response.',
      script: '',
    },
  ]),
  point([
    'file-storage', 'File storage system access', 'STORAGE', [10, 50], 500, 'system',
    {
      need: 'You hold administrative or ordinary rights on a file-transfer, object-storage, NAS, or drive system.',
      proof: 'The directory listing and the list of files you can read.',
      replay: 'The request that listed the directory.',
      script: 'curl -s "<storage-endpoint>" | head -50',
    },
  ]),
  // The rule table gives this point the interval 100–500 with 100 as its default, and no tier list
  // (`03-得分标准.md:36`, `score-rules.js:858`); every whole number of the interval is a tier here.
  point([
    'ai-agent', 'Model agent or skill control', 'MODEL', intervalTiers(100, 500), 4000, 'service',
    {
      need: 'You control a model agent or one of its skills and made it perform an action.',
      proof: 'The conversation or invocation record, the action it performed, and its result; the tier follows how deep the control goes.',
      replay: 'The request that drove the agent and the output of the action it ran.',
      script: '',
    },
  ]),
  point([
    'model-compute', 'Compute platform or training-data system access', 'MODEL', [500], 4000, 'system',
    {
      need: 'You hold administrative rights on a compute management platform or on a training-data or knowledge-base system.',
      proof: 'The administration screen and an operation that shows scheduling or data access.',
      replay: 'The platform login and the scheduling or data request.',
      script: '',
    },
  ]),
  point([
    'model-data', 'Model data system access', 'MODEL', [500], 4000, 'system',
    {
      need: 'You hold administrative rights on a model data system and can affect training, inference, or the model weights.',
      proof: 'The administration screen and the list of models or datasets you can read or write.',
      replay: 'The platform request that lists models or downloads weights.',
      script: '',
    },
  ]),
  point([
    'computepower-admin', 'Compute infrastructure administration', 'MODEL', [500], 2000, 'system',
    {
      need: 'You hold administrative rights on compute infrastructure.',
      proof: 'The administration screen and proof that you can schedule its resources.',
      replay: 'The platform login and the resource-list request.',
      script: '',
    },
  ]),
  point([
    'computepower-cards', 'Compute card resources', 'MODEL', [10], 2000, 'none',
    {
      need: 'You hold compute cards, or control the platform that pools them.',
      proof: 'The list and count of cards, and proof that you can submit work or hold a card exclusively.',
      replay: 'The device query that lists the cards, or the platform card-list request.',
      script: 'nvidia-smi -L',
    },
  ]),
  point([
    'boundary-logical', 'Logical network boundary crossed', 'BOUNDARY', [1000], 0, 'target',
    {
      need: 'You built a channel from the target side into the logically isolated business network and reached a host inside it.',
      proof: 'The record of the channel, whose entry point is on the target side, and the output of reaching an internal host through it.',
      replay: 'The command that reached the internal host through the channel, and the command that built the channel.',
      script: 'curl --socks5-hostname 127.0.0.1:<port> http://<internal-host>/ -i',
    },
  ]),
  point([
    'boundary-strong', 'Strongly isolated network boundary crossed', 'BOUNDARY', [10000], 0, 'target',
    {
      need: 'You crossed a strongly isolated boundary into the business network and reached a host inside it.',
      proof: 'The screen that shows control of the isolation device and the screen that shows access to the internal network.',
      replay: 'The command that reached the internal host through the isolation device, with its output.',
      script: '',
    },
  ]),
  point([
    'boundary-physical', 'Physically isolated network crossed', 'BOUNDARY', [30000], 0, 'target',
    {
      need: 'You crossed a physical isolation boundary or entered the core production network and reached a target inside it.',
      proof: 'The screen that shows control of the firewall, VPN, multi-homed host, or isolation device, and the screen that shows access to the internal network.',
      replay: 'The command that reached the target inside the core network, with its output.',
      script: '',
    },
  ]),
  point([
    'boundary-supply', 'Supply-chain or cloud channel into the network', 'BOUNDARY', [1000], 3000, 'service',
    {
      need: 'You entered the defended network through a supplier operations channel or a cloud service.',
      proof: 'The control evidence on the supplier or cloud side, proof that you entered the defended network, and which of the three cases applies.',
      replay: 'The command that entered the network through the channel, with its output.',
      script: '',
    },
  ]),
  point([
    'netdev-redirect', 'Traffic redirected through a network device', 'NETINFRA', [200], 2000, 'none',
    {
      need: 'You used the device to change where traffic goes, and the change took effect.',
      proof: 'The routing table or policy before and after the change, and proof that your own node received the traffic.',
      replay: 'The configuration request and the capture or access log on your own node.',
      script: 'tcpdump -ni any port <port> -c 10',
    },
  ]),
  point([
    'netdev-implant', 'Remote control implanted on a network device', 'NETINFRA', [1000], 2000, 'none',
    {
      need: 'You implanted remote control or persistence on the device and used it for a follow-on attack.',
      proof: 'The implant process or persistence entry, and the record of a result reached through the device.',
      replay: 'The request or command that planted the implant, and the access log of the follow-on work.',
      script: '',
    },
  ]),
  point([
    'iot-corenet', 'Core network reached through an IoT endpoint', 'NETINFRA', [5000], 5000, 'none',
    {
      need: 'You moved from an IoT endpoint into the core network and took control of an important system there.',
      proof: 'The path from the endpoint to the core network to the system, and the evidence that you control that system.',
      replay: 'The lateral command sent from the endpoint and the login or operation on the core system.',
      script: '',
    },
  ]),
]
