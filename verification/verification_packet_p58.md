# 验证包 P58（≤15 行）
1. 待核 A：独立 venv 的 Python=3.12.10；TSB_AD==1.5；wheel SHA256=4db218b330e8daf845447a714e5367d934d41b67bba4d2310dc41225d962127f。
2. 待核 B：数据 `data/external/TSB-AD-U/006_NAB_id_6_Traffic_tr_2579_1st_5839.csv` SHA256=00438b9c44bef619489cbc26f8ecb5cf8e4a8e0be242c74a3f8d71b913cddfc6；10319 行/1030 正标签/5 个事件（5839–6044、7080–7285、8423–8628、8731–8936、9977–10182）；文件在官方 `TSB-AD-U-Eva.csv`；train=2579、test=7740；官方 `find_length_rank(data,rank=1)`=125。
3. 待核 C（官方 main.py 全序列无监督协议）：IForest（官方 Optimal_Uni HP n_estimators=200）VUS-PR=0.34069163887628884；Sub_PCA（periodicity=1,n_components=None）VUS-PR=0.22765786543709685。
4. 待核 D（严格官方切分变体：只用前缀2579拟合、评suffix）：IForest 需重放 fit-time 窗列 zscore 后 VUS-PR=0.32738124918994316；Sub_PCA=0.225516225203207。
5. 待核 E（上游缺陷/反例）：TSB-AD 1.5 `IForest.decision_function(raw data)` 返回常数（unique=1，std=2.7755575615628914E-17）；若直接用它会误得 VUS-PR≈0.1673。该分数无信息、不可用于结论；重放训练窗 mean/std（ddof=0）后得到 D 的 0.32738。
6. 待核 F（冻结 P54，仅换数据与切分）：NAB_id_6 taxi 的 VUS-PR=0.27963922486752346；5/5 事件；44 告警=35TP+9FP；窗外 9/6710=0.0013412816691505216；延迟中位 84 窗；rHat=256（网格上界）；告警规则 p<3e-5 且 |z|>1.5。
7. 待核判据：同 test suffix（7740）/同官方 `get_metrics`、slidingWindow=125、同 labels；P54 若低于最佳官方轻量基线，则停止自研检测器调参。当前 P54 0.2796 < split-IForest 0.3274 且 < 官方全序列 IForest 0.3407。
8. 原始证据（相对 `research-temporal-sandbox/`）：`experiments/tsbad-001/out/tsbad-baselines.json` SHA256=8003f3fa00f3a8d1e5527f724c91bc0eef7359bc61afa6b524958dc484c8639c。
9. 原始证据：`experiments/tsbad-001/out/p54-taxi.json` SHA256=da541317cb701d8c0552b40540a950ddc6dd4b9dafac1637d18c0ac7819d55ac；逐点分数 `.../p54-taxi-test-scores.csv` SHA256=9ca3a674c3299cc78b67f11cef51ed6a936f4d668bf066e1847d7824dc1efb4e（7740 数据行）。
10. 原始证据：`experiments/tsbad-001/out/p54-taxi-official-metrics.json` SHA256=07336abb7ed3feccfc1ac339c998aa10762ee5224db47c35e77f77f889ff0347；`_vendor/tsbad-pip-freeze.txt` SHA256=77e7018f70a1fc2def221c4e048bda98aecb130d61e30d559c2a11e0d413607e。
11. 来源脚本：`experiments/tsbad-001/run_official_baselines.py`、`run_p54_taxi.mjs`、`eval_p54_metrics.py`、`run_split_iforest_fixed.py`（均在 `research-temporal-sandbox/experiments/tsbad-001/`；数据/标签原源为官方 TSB-AD-U.zip 与本工作区 NAB taxi，TSB-AD 官方仓库 TheDatumOrg/TSB-AD）。
12. 复核请求：独立读取原源并重算；至少核对 C–F 的 VUS-PR、事件/TP/FP、rHat、窗口、数据哈希与标签对齐；核对 P54 拟合只用 train prefix 且 train 全为正常；核对 naive IForest 常数并判断 D 的 zscore 修复是否合理。
13. 反例/陷阱检查：若忽略 E 会得到相反结论；若用官方全序列 VUS-PR 与 P54 的 test-only 分数直接比也会混淆口径——请同时报告两种口径并说明哪种是公平 split 对比。
14. 输出：只接受有文件/命令证据的 verdict；报告 PASS/FAIL、任何偏离数字、是否支持“停止自研检测器调参”的决定；不沿用主代理结论。
15. 复核后补充：P54 的 VUS-PR 评分层对所有 test 点新增 dense −log10(p)（原 P54 仅在 |z|>1.5 算 p）；P54 在线方差由 P47 在同一 NAB taxi 上开发，故这不是独立新数据确认；VUS-PR 低不等同事件级更差（P54 5/5，split-IForest Event-F1 0.57143），决策仅限本序列/排名目标。
