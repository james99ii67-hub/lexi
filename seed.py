import json
rows="""essential|adj.|必要的、不可或缺的|Clean water is essential for good health.|乾淨的水對健康不可或缺。|essential for|vital|optional
approach|n. / v.|方法；接近|We need a new approach to waste reduction.|我們需要新的減廢方法。|an approach to|method|approach vs. reach
significant|adj.|重大的、顯著的|The new bus route made a significant difference to our daily lives.|新公車路線大幅改變了我們的日常生活。|a significant difference|substantial|sufficient
maintain|v.|維持、保養|Regular exercise helps maintain a healthy weight.|規律運動有助於維持健康的體重。|maintain a balance|preserve|contain
benefit|n. / v.|益處；受益|Students benefit from regular feedback.|學生從定期回饋中受益。|benefit from|gain|profit
adapt|v.|適應、改編|It took me a month to adapt to the colder climate.|我花了一個月適應較冷的氣候。|adapt to|adjust|adopt
opportunity|n.|機會|The exchange program gave us an opportunity to practice English.|交換計畫讓我們有機會練習英文。|an opportunity to|chance|possibility
prevent|v.|防止|The heavy rain did not prevent us from finishing the race.|大雨沒有阻止我們跑完比賽。|prevent someone from|stop|protect
evidence|n.|證據|There is little evidence to support his claim.|幾乎沒有證據支持他的說法。|strong evidence|proof|evident
reduce|v.|減少|Taking the train can reduce air pollution.|搭火車能減少空氣污染。|reduce costs|decrease|reuse
available|adj.|可取得的、有空的|Free tickets are available at the front desk.|服務臺可索取免費票券。|available to|accessible|valuable
challenge|n. / v.|挑戰|Finding a quiet place to study can be a challenge.|找個安靜的讀書地點可能是項挑戰。|face a challenge|difficulty|change
aware|adj.|察覺到的|Are you aware of the risks involved?|你是否知道其中的風險？|be aware of|conscious|awake
affect|v.|影響|A lack of sleep can affect your memory.|睡眠不足會影響記憶力。|affect performance|influence|effect
consider|v.|考慮、認為|Have you ever considered studying abroad?|你曾考慮出國念書嗎？|consider doing|contemplate|regard
accurate|adj.|準確的|The forecast turned out to be accurate.|結果預報很準確。|accurate information|precise|acute
expand|v.|擴大|The library plans to expand its collection.|圖書館計畫擴充館藏。|expand a business|enlarge|expend
impact|n. / v.|衝擊、影響|Tourism has a major impact on the local economy.|觀光對當地經濟有重大影響。|have an impact on|effect|compact
resource|n.|資源|Water is a precious natural resource.|水是珍貴的天然資源。|natural resources|asset|source
achieve|v.|達成|They worked together to achieve their goal.|他們合作達成目標。|achieve a goal|accomplish|receive
supply|n. / v.|供應、供給品|Local farms supply the school with vegetables.|當地農場供應學校蔬菜。|supply A with B|provide|apply
reliable|adj.|可靠的|We need a reliable source of information.|我們需要可靠的資訊來源。|reliable data|dependable|reliant"""
data=[]
for line in rows.splitlines():
 w,p,m,e,t,c,s,f=line.split('|')
 data.append(dict(id='lexi-'+w,word=w,pos=p,meaning=m,example=e,translation=t,collocations=[c],synonyms=[s],confusions=[f],source='Lexi 精選',tags=['學測基礎'],createdAt='2026-12-16T00:00:00Z',updatedAt='2026-12-16T00:00:00Z'))
json.dump(data,open('public/vocabulary.json','w'),ensure_ascii=False,indent=2)
