# P44 独立复核记录（fresh subagent verify-p44-real）

- 数值全复现；同意“预注册相对判据PASS；绝对保真未建立；五维总门禁未过”。按 prereg Q2→H44规则，H44记PASS（仅该数据/该指标），不能用“H44 FAIL”。
- 数据SHA d8fa6f7f…32856d、265,771B、10320数据行(表头外)、时间2014-07-01 00:00→2015-01-31 23:30、10319间隔全1800s、整数范围8..39197；train0..7223/test7224..10319边界相邻30min、无重叠/shuffle；fit/均值/季节桶只用train；maxCount仅扩logFact。
- 独立Python+Node复跑：λ=[3561.19153930936,9090.36504297175,16842.68256907546,23114.72244360573]、T差4.4e-15、53轮converged、trainTotalLL -980,791.0199366（差2.5e-6）、trainAvg -135.7684136；E步Σγ7224、T行和1、平稳残差9e-16。HMM留出meanLL -167.1175273460，逐窗数组最大差1.4e-9；iid -2084.3641582282、seasonal -462.7141464051（336/336桶有训练点，fallback0）；差值+1917.2466308821/+295.5966190591。全3096数组finite；elapsed2.1236s、复跑2.245s≪120。
- 绝对保真诊断：Poisson oracle μ=x平均 -5.6059；post-hoc iid NB -10.5467/季节NB -9.8511（非预注册）；HMM平均-167.1175，25%分位-219.35、min -3506.51、149/3096窗<-500；几何平均窗概率≈2.6e-73；隐含lag1 ACF .9258 vs train.9692/test.9731。overdispersion3071.65主要否证iid单一Poisson，HMM边际方差43.637M vs train47.178M，不能说HMM方差完全不匹配；应引oracle/NB/ACF为证据。
- current generic-em-stable数学通过；q1Valid bug已修为fit.totalLogLik，全搜索无残留；初版旧文件被覆盖无法独立验旧态，但Number.isFinite(undefined)=false可信、只影响decision不影响likelihood。数据mtime17:13:39→prereg17:14:30→script17:15:21→evidence17:15:32，预注册早于最终运行。
