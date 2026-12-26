# P37 独立复核包（G1 faster-mixing k=16 dose-response）

- 待核结论：G1（λ[1.5,4.5,7.5,10.5]/停.92）在k=16、全新审计域独立拟合3/4态并BIC选4后，用拟合4态相邻间距中位Δ作唯一备择与独立标定，通过Q0/Q1/Q2；H37 PASS（仅该合成世界；k16为k4四倍、k8两倍有效观测信息，不是免费）。
- 证据`prototype/stat-sentinel-four-hmm/evidence/p37-k16-G1-evidence.json` sha `c6d73afa05375ec8ee47bf2d512120340d3a8211e0e55e4e6dcb2d847044db22`。预注册`experiments/PILOT-037-k16-g1-dose-response.md`；代码`run-k16-g1-dose-response.mjs`。
- 配置：k16、4320窗、changeIndex720、nFit80、nSelectTest1000、nTrain1500、nTest2000、nShift1000；域fit0x9000004b/select4d/train4e/test58/shift5b；域审计旧超集1,055,966，候选5580种子0交/内部0。
- 拟合：k3 λ[24.0071,72.6286,144.2158]（15轮）；k4 λ[24.0072,72.0538,120.0527,167.9240]（5轮），均收敛/valid；select4=1000/1000=100%，meanΔ/window .917346；Δ*=47.998900737944126（拟合相邻间距中位）。
- 检测：阈值9.891772956409751、allowed7、trainFA7；留出FA12/2000=.60%；shift n1000，60窗808/1000=80.8%，全检出999/1000、中位19；120/240=961/997；preFA1；elapsed60624.6189ms≤120000。
- 剂量对照（仅P34/P36记录）：G1 k4 60窗64.1%/中位36/FA.55%；k8 76.0%/27/FA.60%；k16 80.8%/19/FA.60%。三项nFit/nSelectTest不同，不是严格只变k受控；只报观测信息倍率，不声称token/算力/净收益同倍率或免费。
- 独立检查：SHA/旁文件、域审计0交、λ/T/迭代/选择/Δ*/阈值/allowed/trainFA、FA/60/120/240/中位、预算；可完整内存重跑确认逐位一致；给逐项PASS/FAIL/INCONCLUSIVE+反例，明确是否同意H37 PASS。
