"""Builds site/projects.json from the CC0 list github.com/tonyzedginidze/awesome-opensource-ai.

  python3 site/make_index.py <README.md> <commit>              rebuild, no network
  python3 site/make_index.py <README.md> <commit> --licenses   first read every project's own license file again

Where a license comes from: the project's own LICENSE file when we could read it (site/.licenses.json, with the date),
else the words of the list, else null. The file wins: on 29 Dec 2026 the list was wrong or out of date for about 30 projects.
Not covered: licenses of model weights, of bundled third-party code, and of folders that only say so inside themselves.
"""
import collections, concurrent.futures, datetime, hashlib, json, os, re, sys, time, urllib.error, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
OUT, CACHE = os.path.join(HERE, 'projects.json'), os.path.join(HERE, '.licenses.json')
TAB = {'1': 'Core', '2': 'Models', '3': 'Serving', '4': 'Agents', '5': 'RAG', '6': 'Media', '7': 'Training', '8': 'Ops', '9': 'Evals',
       '10': 'Safety', '11': 'Domains', '12': 'Interfaces', '13': 'Dev tools', '14': 'Learn'}
SKIP = {'Face Swap & Deepfake'}
# Websites, forums and leaderboards: nothing to download, build on or license.
DROP = {
    'https://paperswithcode.com', 'https://huggingface.co/papers', 'https://huggingface.co/spaces/open-llm-leaderboard',
    'https://discuss.huggingface.co', 'https://www.reddit.com/r/LocalLLaMA', 'https://huggingface.co/learn', 'https://academy.langchain.com',
}
# Entries the list files under the wrong heading: address -> (tab, section).
MOVE = {
    'https://github.com/collabora/WhisperLive': ('Models', 'Speech & Audio Model Codebases'),
    'https://github.com/huggingface/finetrainers': ('Training', 'Full Training Frameworks'),
    'https://github.com/pytorch/audio': ('Models', 'Speech & Audio Model Codebases'),
    'https://github.com/stanfordnlp/stanza': ('Core', 'NLP & Transformers'),
}

# Words of the list that its project contradicts: address -> [(from, to)].
FIX = {'https://github.com/oss-invisible/playwright': [(' MIT (wrapper) + MPL-2.0 (patches).', '')]}

# Projects whose own README says so, read on 29 Dec 2026. Said in the description, because the list does not.
OLD = {
    **dict.fromkeys(['https://github.com/' + r for r in ('continuedev/continue', 'kubeflow/katib', 'illuin-tech/colpali', 'meta-pytorch/torchtune',
                                                         'alteryx/featuretools', 'fern-api/fern')], 'No longer maintained, says its README.'),
    'https://github.com/microsoft/graphrag': 'In maintenance mode, says its README: fixes only.',
}

# Licenses a person has to read: more than one license, extra terms, or a file that is not the plain text.
# Read on 29 Dec 2026 in the project's LICENSE file (README where there is none or where it says more).
HAND = {
    # part of the repository is under other, paid or restricted terms
    **dict.fromkeys(['Agenta-AI/agenta', 'BerriAI/litellm', 'Significant-Gravitas/AutoGPT', 'activepieces/activepieces', 'different-ai/openwork',
                     'langfuse/langfuse', 'meilisearch/meilisearch', 'mutonby/openshorts', 'onyx-dot-app/onyx', 'trycua/cua'], 'MIT (parts excluded)'),
    **dict.fromkeys(['NVIDIA/TensorRT-LLM', 'Osmantic/ODS', 'SourceWeft/SourceWeft', 'TabbyML/tabby', 'mastra-ai/mastra', 'milind-soni/OpenMausBot',
                     'modular/modular', 'pipeshub-ai/pipeshub-ai', 'pollen-robotics/microduck_rl', 'simstudioai/sim', 'traceroot-ai/traceroot'],
                    'Apache-2.0 (parts excluded)'),
    'isaac-sim/IsaacLab': 'BSD-3-Clause (parts excluded)', 'usemoss/moss': 'BSD-2-Clause (parts excluded)', 'weaviate/weaviate': 'BSD-3-Clause (parts excluded)',
    # code is open, some of the project's own model weights are not
    **dict.fromkeys(['mertkayacs/xdfdet', 'modelscope/FunASR', 'moonshine-ai/moonshine'], 'MIT (weights differ)'),
    **dict.fromkeys(['NVlabs/Eagle', 'google-research/timesfm', 'multimodal-art-projection/YuE'], 'Apache-2.0 (weights differ)'),
    'meta-llama/PurpleLlama': 'MIT and Llama Community License',
    # a standard license with conditions added, or the project's own terms
    **dict.fromkeys(['labring/FastGPT', 'opendatalab/MinerU', 'unclecode/crawl4ai'], 'Apache-2.0 with extra conditions'),
    'Alex663028/Alex-Novel-Platform': 'Apache-2.0 with Commons Clause', 'codealong/codealong': 'MITNC-1.0', 'n8n-io/n8n': 'Sustainable Use License',
    'open-webui/open-webui': 'Open WebUI License', 'oss-invisible/playwright': 'PolyForm Noncommercial 1.0.0', 'pathwaycom/pathway': 'BUSL-1.1',
    'NVIDIA/cosmos': 'OpenMDW-1.1',
    # your choice
    'RediSearch/RediSearch': 'AGPL-3.0 or SSPL-1.0 or RSALv2', 'elastic/elasticsearch': 'AGPL-3.0 or SSPL-1.0 or Elastic-2.0',
    'supervc-stack/VectorChord': 'AGPL-3.0 or Elastic-2.0', 'orbi-build/orbi': 'AGPL-3.0 or Sustainable Use License',
    'rust-ml/linfa': 'MIT or Apache-2.0', 'ultrafastmov/ultrafast': 'MIT or Apache-2.0',
    # different parts, different open licenses
    'EvolvingLMMs-Lab/lmms-eval': 'MIT and Apache-2.0', 'modelcontextprotocol/ruby-sdk': 'MIT and Apache-2.0', 'modelcontextprotocol/swift-sdk': 'MIT and Apache-2.0',
    'oraios/serena': 'GPL-3.0 and MIT', 'unslothai/unsloth': 'Apache-2.0 and AGPL-3.0', 'wenlan-app/wenlan': 'Apache-2.0 and AGPL-3.0', 'zed-industries/zed': 'GPL-3.0 and Apache-2.0',
    # plain licenses in an unusual file: short notice, third-party texts below, or only named in the README
    **dict.fromkeys(['Canner/WrenAI', 'ComposioHQ/awesome-claude-skills', 'EleutherAI/gpt-neox', 'NVIDIA-NeMo/Guardrails', 'NVIDIA/Model-Optimizer', 'ServiceNow/BrowserGym',
                     'TencentCloud/CubeSandbox', 'Unity-Technologies/ml-agents', 'agentscope-ai/agentscope', 'anthropics/skills', 'apache/beam', 'apache/burr',
                     'apache/hamilton', 'apache/hudi', 'apache/iceberg', 'apache/maka', 'apache/spark', 'camel-ai/owl', 'datajuicer/data-juicer', 'delta-io/delta',
                     'google/flax', 'higress-group/higress', 'hpcaitech/ColossalAI', 'huggingface/lerobot', 'janhq/jan', 'mozilla-ai/llamafile', 'oramasearch/orama',
                     'ray-project/ray', 'stanfordnlp/stanza', 'strands-agents/harness-sdk', 'tensorflow/tensorflow', 'vercel/ai'], 'Apache-2.0'),
    **dict.fromkeys(['JaySpiffy/GameAssetStudio', 'NousResearch/hermes-agent', 'Tencent/WeKnora', 'cursor/plugins'], 'MIT'),
    **dict.fromkeys(['NVIDIA/Megatron-LM', 'Tencent/ncnn', 'pytorch/pytorch'], 'BSD-3-Clause'),
    'jlblancoc/nanoflann': 'BSD-2-Clause', 'pgvector/pgvector': 'PostgreSQL', 'tonyzedginidze/svgdiagram': 'AGPL-3.0',
    'dstackai/dstack': 'MPL-2.0', 'vectordotdev/vector': 'MPL-2.0', 'josephmisiti/awesome-machine-learning': 'CC0-1.0',
    'Continuum-AI-Corp/Orca-AI-Incident-Archive': 'CC-BY-4.0', 'zhaoyang97/awesome-papers': 'CC-BY-NC-4.0',
}

# ---------- the words of the list ----------
ONE = (r'(?:Apache(?: License)?[- ]?2\.0|MIT(?:-0)?|BSD(?:[- ][234][- ]Clause)?|(?:AGPL|LGPL|GPL)(?:[- ]?v?\d(?:\.\d)?)?|MPL[- ]?2\.0|CC0(?:-1\.0)?'
       r'|CC[- ]BY(?:-[A-Z]+)*(?:[- ]4\.0)?|ISC|Unlicense|PostgreSQL|Elastic-2\.0|BSL(?: 1\.1)?)')
MANY = ONE + r'(?:\s*(?:/|,| or | and )\s*' + ONE + r')*'
# A last sentence that only names the license is taken off the description. Anything that says more stays.
TAIL = re.compile(r'(?:(?<=[.!?)])|^)\s*(?:Fully |Dual )?(' + MANY + r')(?:[- ](?:dual[- ])?licen[sc]ed?)?(?: \(Community Edition\))?\.?$')
SAID = [re.compile(r'(?<![\w.])(' + MANY + r')(?:[- ](?:dual[- ])?licen[sc](?:ed?|ing)\b)'), re.compile(r'licensed under (?:the )?(' + MANY + r')\b'),
        re.compile(r'^(?:Self-hosted )?(' + ONE + r') (?=context|corpus|AI |GraphRAG)'), re.compile(r'\((' + ONE + r')[,)]'), re.compile(r', (' + ONE + r')\)'),
        re.compile(r'(?<=\. )(' + ONE + r')[.;]'), re.compile(r'under (' + ONE + r') with'), re.compile(r'same (' + ONE + r') repo')]


def spdx(one):
    x = re.sub(r'\s+', '-', one.strip())
    x = re.sub(r'^Apache.*', 'Apache-2.0', x)
    x = re.sub(r'^((?:A|L)?GPL)-?v?(\d)(?:\.0)?$', r'\1-\2.0', x)
    x = re.sub(r'^LGPL-?v?2\.1$', 'LGPL-2.1', x)
    return {'CC0': 'CC0-1.0', 'MPL2.0': 'MPL-2.0', 'BSL': 'BUSL-1.1', 'BSL-1.1': 'BUSL-1.1'}.get(x, x)


def said(text):
    for rule in SAID:
        if m := rule.search(text):
            parts = list(dict.fromkeys(spdx(p) for p in re.findall(ONE, m[1])))
            return (' and ' if ' and ' in m[1] and 'dual' not in m[0] else ' or ').join(parts)
    return None


STARS = r'\d[\d,.]*[kK]?\+? stars'


def clean(text):
    text = re.sub(r'!\[[^\]]*\]\([^)]*\)', '', text)
    text = re.sub(r'\[([^\]]+)\]\([^)]*\)', r'\1', text)
    text = re.sub(r'\s+', ' ', re.sub(r'[*`]', '', text)).strip()
    # Star counts go stale: they are taken out of the sentence, or out with the sentence.
    text = re.sub(r'(?<=[.!?]) (?:Now at )?' + STARS + r'\.', '', text)
    text = re.sub(r'(?<=[.!?]) ' + STARS + r' (?:with )?(\w)', lambda m: ' ' + m[1].upper(), text)
    return re.sub(r' with ' + STARS, '', text)


def read_list(path):
    tab = section = None
    seen = set()
    for line in open(path, encoding='utf-8'):
        if m := re.match(r'## (\d+)\. ', line): tab, section = TAB[m[1]], None; continue
        if line.startswith('## '): tab = None; continue
        if m := re.match(r'#{3,4} (.+)', line): section = m[1].strip(); continue
        if not tab or section in SKIP or not re.match(r'\s*[-*+] ', line): continue
        m = re.match(r'\s*[-*+] (?:\*\*)?\[([^\]]+)\]\((https://[^)\s]+)\)(?:\*\*)?\s*[-–—:]\s*(.+)', line)
        if not m: sys.exit(f'cannot read this entry: {line[:200]}')
        name, url, text = m[1], m[2], clean(m[3])
        if url in DROP or url in seen: continue
        seen.add(url)
        lic, short = said(text), TAIL.sub('', text).strip()
        name = re.sub(r'^[\w.-]+/(?=[\w.-]+$)', '', name)
        for wrong, right in FIX.get(url, []): short = short.replace(wrong, right)
        if url in OLD: short = f'{short} {OLD[url]}'
        c, s = MOVE.get(url, (tab, section or tab))
        yield {'n': name, 'u': url, 'd': short or text, 'c': c, 's': s, 'l': lic}


# ---------- the project's own license file ----------
FILES = ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'COPYING', 'LICENCE', 'LICENCE.md', 'LICENSE.rst', 'License.md', 'license', 'license.md', 'COPYING.md', 'COPYING.txt', 'License.txt', 'LICENSE.APACHE']
PLAIN = {  # words near the top, and the length of the plain text: outside it, something was added or cut
    'Apache-2.0': ('apache license version 2.0, january 2004', 8500, 12300), 'AGPL-3.0': ('gnu affero general public license version 3, 19 november 2007', 30000, 35500),
    'GPL-3.0': ('gnu general public license version 3, 29 june 2007', 30000, 36000), 'GPL-2.0': ('gnu general public license version 2, june 1991', 14000, 18800),
    'LGPL-3.0': ('gnu lesser general public license version 3, 29 june 2007', 6500, 8500), 'LGPL-2.1': ('gnu lesser general public license version 2.1, february 1999', 23000, 27500),
    'MPL-2.0': ('mozilla public license version 2.0', 14500, 17500), 'CC0-1.0': ('cc0 1.0 universal', 5500, 7600), 'CC-BY-4.0': ('attribution 4.0 international', 12000, 20000),
    'BUSL-1.1': ('business source license 1.1', 2500, 6500), 'Elastic-2.0': ('elastic license 2.0', 2500, 6500), 'PostgreSQL': ('postgresql license', 500, 1800),
}


def classify(text):
    t = re.sub(r'[^a-z0-9.;,()/-]+', ' ', text.lower()).strip()
    found = [(t.find(words), name, low <= len(t) <= high) for name, (words, low, high) in PLAIN.items() if 0 <= t.find(words) < 900]
    if found: return min(found)[1] if min(found)[2] else None
    if 'permission is hereby granted, free of charge, to any person obtaining a copy' in t and 'the above copyright notice and this permission notice' in t:
        return 'MIT' if len(t) < 1350 else None
    if 'redistribution and use in source and binary forms' in t:
        three = re.search(r'neither the names? of|be used to endorse', t)
        return ('BSD-3-Clause' if three else 'BSD-2-Clause') if len(t) < (1750 if three else 1450) else None
    return None


def fetch(repo, name):
    for wait in (1, 3, 9, 0):
        try:
            with urllib.request.urlopen(f'https://raw.githubusercontent.com/{repo}/HEAD/{name}', timeout=25) as r: return r.read(300000).decode('utf-8', 'replace')
        except urllib.error.HTTPError as e:
            if e.code == 404: return None
        except OSError: pass
        time.sleep(wait)
    raise SystemExit(f'cannot reach {repo}/{name}: nothing was written')


def own_license(repo):
    name, text = next(((f, t) for f in FILES if (t := fetch(repo, f)) is not None), (None, None))
    if name: value = classify(text)
    else:
        both = {f: fetch(repo, f) for f in ('LICENSE-MIT', 'LICENSE-APACHE')}
        text = '\n'.join(t for t in both.values() if t)
        name = ' + '.join(f for f, t in both.items() if t) or None
        value = 'MIT or Apache-2.0' if all(both.values()) else classify(text) if name else None
    return repo, {'l': HAND.get(repo, value), 'file': name, 'sha': hashlib.sha256(text.encode()).hexdigest()[:16] if name else None}


def repo_of(url):
    m = re.match(r'https://github\.com/([^/]+/[^/#?]+)', url)
    return m and m[1]


def refresh(projects):
    old = json.load(open(CACHE))['repos'] if os.path.exists(CACHE) else {}
    repos = sorted({r for p in projects if (r := repo_of(p['u']))})
    with concurrent.futures.ThreadPoolExecutor(10) as pool: new = dict(pool.map(own_license, repos))
    for repo, x in new.items():
        if old and x['sha'] != old.get(repo, {}).get('sha'): print('changed or new, read it:', repo, old.get(repo, {}).get('l'), '->', x['l'])
        if not x['l']: print('not recognised, the list is used:', repo, x['file'])
    json.dump({'checked': datetime.date.today().isoformat(), 'repos': new}, open(CACHE, 'w'), indent=0, sort_keys=True)


# Projects the list does not have. Licenses read in their own files on 30 December 2026.
ADD = [
    {'n': '9router', 'u': 'https://github.com/decolua/9router', 'd': 'A router on your own computer: one OpenAI-compatible address for many model services, with a dashboard. Works with Kabto through its bridge.', 'c': 'Serving', 's': 'High-performance Serving & API Servers', 'l': 'MIT'},
    {'n': 'Rattle', 'u': 'https://github.com/anthropics/rattle', 'd': 'A language like Rust in which the compiler proves that a function does what its contract says. Research preview, not maintained, x86-64 Linux only.', 'c': 'Dev tools', 's': 'Testing & Debugging Tools', 'l': 'Apache-2.0'},
    {'n': 'Diffy', 'u': 'https://github.com/hitSlop/Diffy', 'd': 'Shows what changed in your code, across worktrees and GitHub pull requests.', 'c': 'Dev tools', 's': 'Testing & Debugging Tools', 'l': 'MIT'},
]


def main():
    source, commit = sys.argv[1], sys.argv[2]
    projects = list(read_list(source))
    for extra in ADD:
        projects.insert(max(i for i, x in enumerate(projects) if x['c'] == extra['c'] and x['s'] == extra['s']) + 1, dict(extra))
    if '--licenses' in sys.argv: refresh(projects)
    cache = json.load(open(CACHE))
    differ = []
    for p in projects:
        own = (cache['repos'].get(repo_of(p['u'])) or {}).get('l')
        if own and p['l'] and own != p['l']: differ.append(f"{p['n']}: list {p['l']}, project {own}")
        p['l'] = own or p['l']
    # Two projects with one name: say whose it is.
    same = collections.Counter(p['n'].lower() for p in projects)
    for p in projects:
        if same[p['n'].lower()] > 1: p['n'] += f" ({p['u'].split('/')[3]})"
    json.dump({'source': 'https://github.com/tonyzedginidze/awesome-opensource-ai', 'license': 'CC0-1.0', 'commit': commit, 'checked': cache['checked'], 'projects': projects},
              open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(len(projects), 'projects,', len({p['s'] for p in projects}), 'sections,', dict(collections.Counter(p['c'] for p in projects)))
    print(collections.Counter(p['l'] for p in projects).most_common())
    print(len(differ), 'where the project says otherwise than the list:', *differ, sep='\n  ')


if __name__ == '__main__': main()
