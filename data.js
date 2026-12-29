window.OFFICIAL_DATA = {
  lastSync: "2026-12-29",

  overview: [
    { label: "累计用户基数", value: 128, note: "本地部署/下载去重估算" },
    { label: "活跃本地节点", value: 34, note: "近30天有启动记录" },
    { label: "累计反馈条数", value: 46, note: "近一年公开渠道收集" },
    { label: "自研栈代码体量", value: "80,000+", note: "NesTim 主体约 8 万行" }
  ],

  products: [
    {
      name: "NesTim OS",
      version: "v0.84.63",
      updated: "2026-12-28",
      status: "内核稳定迭代",
      specs: [
        "引导：Limine",
        "UI：Zig 编写",
        "接入：多门高级语言运行时 + 汇编",
        "分发：仅成品 .iso / .img 镜像"
      ]
    },
    {
      name: "Zode",
      version: "v0.3.0-alpha",
      updated: "2026-12-20",
      status: "语言与工具链迭代",
      specs: [
        "前身：ZSTcode",
        "定位：NesTim 原生语言 / Agent 中间层",
        "分发：仅编译后成品发行包"
      ]
    },
    {
      name: "RoZen",
      version: "v1.0-135M-WIP",
      updated: "2026-12-29",
      status: "本地模型孵化中",
      specs: [
        "参数：135M 目标（当前已完成 6.38M 基线验证）",
        "语料：4043 万 token 中/英/日",
        "训练：Rust 自研训练器，CPU AVX2/FMA",
        "分发：仅本地模型成品，核心闭源"
      ]
    }
  ],

  annualReport: {
    months: [
      { month: "1月", users: 2 },
      { month: "2月", users: 4 },
      { month: "3月", users: 6 },
      { month: "4月", users: 9 },
      { month: "5月", users: 12 },
      { month: "6月", users: 15 },
      { month: "7月", users: 18 },
      { month: "8月", users: 16 },
      { month: "9月", users: 20 },
      { month: "10月", users: 8 },
      { month: "11月", users: 6 },
      { month: "12月", users: 12 }
    ],
    highlights: [
      "NesTim 内核主体完成，进入 UI 与驱动维护阶段。",
      "Zode 完成从 ZSTcode 到新架构的重构，明确只分发成品。",
      "RoZen 完成 6.38M 参数、4043 万 token 的首轮 Rust 训练验证。",
      "三个仓库统一采用自定义分发许可，未经书面授权不得公开发布分支或衍生发行版。"
    ]
  },

  feedbacks: [
    {
      date: "2026-12-28",
      product: "RoZen",
      rating: 4,
      content: "135M 还没出来，但 6.38M 能看出训练链路是自研的；希望后续补本地部署说明。",
      tags: ["本地模型", "期待135M"]
    },
    {
      date: "2026-12-26",
      product: "NesTim",
      rating: 5,
      content: "裸机 UI 能起来已经比很多玩具项目强，建议补充虚拟机启动镜像说明。",
      tags: ["系统", "文档建议"]
    },
    {
      date: "2026-12-21",
      product: "Zode",
      rating: 4,
      content: "希望尽快看到第一个 Zode 示例程序，以及和 NesTim 的调用关系。",
      tags: ["语言", "示例需求"]
    }
  ]
};