# P43 独立复核记录（fresh subagent verify-p43-paired）

- 同意H43 PASS（Q1/Q2均过）；限定同批n4离线诊断，不证明父编排/实时/硬隔离/总净收益。
- 五SHA匹配：02 10ff15e7…575d4、03 5ba2c5d0…1ba6e、05 7d65903c…d10、06 f84fe5c7…3847b、score a105c4df…87516。
- 四报告无包装；词100/27/94/150、证据4/3/4/5、数字锚4/3/3/4；4/4格式正确、4/4诊断正确（02 server_outage、03 inconclusive、05 arrival_burst、06 inconclusive），与score字段零差异；P42去包装也4/4正确。
- 四子日志每子4usage/3tools（合计16usage/12tools），input23,245+cache362,496=billed385,741，output7,136，total392,877；逐子95,566/97,112/99,990/100,209。四子均fresh/depth1/同根/同模型preset；read各bundle、write各报告、pwsh只校验，未见key/manifest/其它case/旧报告/脚本/联网/子派活（权限实际danger-full-access，审计≠硬隔离）。
- P42同批185,500（6usage/8tools）重算一致；185,500/392,877=47.215795%，省52.784205%；P43首子create09:04:39.163→末report09:04:52.7639859=13.6009859s，末事件到09:04:59.542=20.379s，13.601s仅报告落盘窗口。P42/P30旧件未改。
- 备注：P43 prompt保留1-4实质清单但未逐字含P42额外强调句，影响忽略不计；52.78%为子token机械比，不是美元/父编排/净收益。
