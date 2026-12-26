# P43 独立复核包（同批四告警：cautious batch vs 四独立子Agent配对成本/质量）

- 待核结论：在P42同一新批ad2cd334四告警02/03/05/06上，4个独立fresh子Agent用与P42 batch相同多因清单，各只读自己bundle；4/4格式有效且**4/4正确**→Q1 PASS；四子session合计 **16 calls / 392,877 totalTokens**（billed385,741/output7,136/cache362,496），> P42同批 cautious batch的185,500 → Q2 PASS；H43 PASS。**同批配对支持：cautious batch 4/4同质量，token为392,877的47.22%，少花52.78%**；仅离线诊断token，不含父编排/实时/硬隔离/美元，不推总体准确率/净收益。
- 四报告`prototype/delegation-child/evidence/p30-batch-ad2cd334/case-{02,03,05,06}/p43-case-report.json` sha：02 `10ff15e7…575d4`、03 `5ba2c5d0…1ba6e`、05 `7d65903c…d10`、06 `f84fe5c7…3847b`；score `p43-score.json` sha `a105c4df…87516`。
- 四子session逐项：02 4calls/95,566 tokens（billed94,648/output918/cache89,088）、03 4/97,112（95,720/1,392/90,240）、05 4/99,990（97,657/2,333/92,288）、06 4/100,209（97,716/2,493/90,880）；合计16calls/392,877（billed385,741、output7,136、cache362,496）。created09:04:39.163-169Z，最后report mtime09:04:52.7639859Z（首子created到末报告13.601s）。
- 评审：P43 score valid_format4/4、correct4/4；隐藏key同P42批（02 server_outage、03 inconclusive、05 arrival_burst、06 inconclusive）。P42 batch同批为185,500/4correct；185,500/392,877=47.22%（省52.78%）。历史P30四子340,594只作背景（不同批）。
- 预注册`experiments/PILOT-043-same-batch-paired-cost.md`；代码`p43-score.mjs`；输入/隐藏key复用ad2cd334 manifest。待核检查：4报告SHA/实际schema/词数/证据锚/诊断正确性；逐子日志calls/tokens/时间、四子直接fresh、仅读各自bundle/写报告无越界；合计与比例/预算；P42同批证据未被改；明确同意H43 PASS及限定（n4、离线、无父编排/实时/净收益）。
