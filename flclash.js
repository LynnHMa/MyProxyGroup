function main(config) {
  // 1. 提取订阅里的真实节点名（顺手过滤掉“剩余流量 / 套餐到期”这类信息伪节点）
  const rawProxies = (config.proxies || []).map(p => p.name);
  if (rawProxies.length === 0) return config;
  const realProxies = rawProxies.filter(
    name => !/剩余流量|套餐到期|到期时间|流量重置|官网|公告/.test(name)
  );
  const selectableNodes = realProxies.length > 0 ? realProxies : rawProxies;
  const withDefault = ["节点选择", ...selectableNodes];

  // 2. 分组清理、改名与补全（删除分组时分别指定接管去向：国内直连改 DIRECT，谷歌等海外服务改 节点选择！）
  const removeGroupFallback = {
    "磁力下载": "DIRECT",
    "哔哩哔哩": "DIRECT",
    "抖音": "DIRECT",
    "微软服务": "DIRECT",
    "苹果服务": "DIRECT",
    "谷歌服务": "节点选择"
  };
  const renameMap = {
    "Twitter": "X"
  };

  let groups = (config["proxy-groups"] || [])
    .filter(g => !(g.name in removeGroupFallback))
    .map(g => {
      const nextName = renameMap[g.name] || g.name;
      let proxies = (g.proxies || [])
        .filter(p => !(p in removeGroupFallback))
        .map(p => renameMap[p] || p);

      // 给原订阅里只有「节点选择」的 Gemini 组补全可选节点，方便随时单独切节点
      if (nextName === "Gemini" && proxies.length <= 1) {
        proxies = [...withDefault];
      }
      return { ...g, name: nextName, proxies };
    });

  // 3. 新增常用分组（AI + 开发 + 社区）
  const customGroupNames = [
    "Claude",
    "Grok",
    "Muse",
    "ArenaAI",
    "GitHub",
    "HuggingFace",
    "X"
  ];
  for (const name of customGroupNames) {
    if (!groups.some(g => g.name === name)) {
      groups.push({
        name,
        type: "select",
        proxies: [...withDefault]
      });
    }
  }

  // 4. 分组重新排序：核心控制 → 高频 AI → 开发/常用社区 → 低频吃灰
  const groupOrder = [
    // 核心
    "节点选择",
    "自动选择",
    // 高频 AI 专区
    "Gemini",
    "Claude",
    "ChatGPT",
    "Grok",
    "Muse",
    "ArenaAI",
    // 开发与常用社区
    "GitHub",
    "HuggingFace",
    "X",
    "Telegram",
    "Steam",
    // 低频 / 吃灰专区
    "Netflix",
    "Copilot",
    "WhatsApp"
  ];
  const orderIndex = new Map(groupOrder.map((name, idx) => [name, idx]));
  groups.sort((a, b) => {
    const ia = orderIndex.has(a.name) ? orderIndex.get(a.name) : 999;
    const ib = orderIndex.has(b.name) ? orderIndex.get(b.name) : 999;
    return ia - ib;
  });
  config["proxy-groups"] = groups;

  // 5. 清洗旧规则里的目标组名（按 removeGroupFallback 分别兜底：谷歌服务改走 节点选择，B站/抖音/微软/苹果改 DIRECT）
  const cleanedRules = (config.rules || []).map(rule => {
    if (typeof rule !== "string") return rule;
    if (/^(AND|OR|NOT|SUB-RULE),/i.test(rule)) return rule;
    const parts = rule.split(",");
    const targetIdx = parts[0] === "MATCH" ? 1 : 2;
    if (parts.length > targetIdx) {
      const target = parts[targetIdx].trim();
      if (target in removeGroupFallback) {
        parts[targetIdx] = removeGroupFallback[target];
        return parts.join(",");
      }
      if (renameMap[target]) {
        parts[targetIdx] = renameMap[target];
        return parts.join(",");
      }
    }
    return rule;
  });

  // 6. 置顶自定义规则：防 QUIC 绕解锁 + 新增高频 AI / 开发 / 社区精准分流
  const customRules = [
    // 拦截 QUIC (仅同时满足 UDP + 443)，防止绕过机场 TCP 解锁
    "AND,((NETWORK,UDP),(DST-PORT,443)),REJECT",

    // Claude (Anthropic)
    "DOMAIN-SUFFIX,claude.ai,Claude",
    "DOMAIN-SUFFIX,claude.com,Claude",
    "DOMAIN-SUFFIX,anthropic.com,Claude",
    "DOMAIN-SUFFIX,claudeusercontent.com,Claude",

    // Grok (xAI)
    "DOMAIN-SUFFIX,grok.com,Grok",
    "DOMAIN-SUFFIX,x.ai,Grok",

    // Muse (Meta AI Agent)
    "DOMAIN-SUFFIX,muse.ai,Muse",
    "DOMAIN-SUFFIX,meta.ai,Muse",
    "DOMAIN-SUFFIX,metaaiusercontent.com,Muse",

    // ArenaAI (LMArena)
    "DOMAIN-SUFFIX,arena.ai,ArenaAI",
    "DOMAIN-SUFFIX,lmarena.ai,ArenaAI",

    // GitHub
    "DOMAIN-SUFFIX,github.com,GitHub",
    "DOMAIN-SUFFIX,github.io,GitHub",
    "DOMAIN-SUFFIX,githubusercontent.com,GitHub",
    "DOMAIN-SUFFIX,githubassets.com,GitHub",
    "DOMAIN-SUFFIX,github.dev,GitHub",
    "DOMAIN-SUFFIX,githubapp.com,GitHub",
    "DOMAIN-SUFFIX,ghcr.io,GitHub",

    // HuggingFace
    "DOMAIN-SUFFIX,huggingface.co,HuggingFace",
    "DOMAIN-SUFFIX,hf.co,HuggingFace",
    "DOMAIN-SUFFIX,hf.space,HuggingFace",

    // X (原 Twitter 补全 x.com 主域)
    "DOMAIN-SUFFIX,x.com,X",
    "DOMAIN-SUFFIX,twitter.com,X",
    "DOMAIN-SUFFIX,twimg.com,X",
    "DOMAIN-SUFFIX,t.co,X"
  ];
  config.rules = [...customRules, ...cleanedRules];

  // 7. 强制双关 IPv6
  if (config.dns) config.dns.ipv6 = false;
  config.ipv6 = false;

  return config;
}
