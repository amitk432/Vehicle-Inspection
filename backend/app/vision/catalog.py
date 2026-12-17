"""Vehicle catalogue for zero-shot ranking and 3D sizing.

Dimensions are approximate published figures in mm (length, width, height, wheelbase) for the
current generation. They size the per-car 3D body; inspectors can override any value per car.
Add rows freely: one line per model.
"""

from functools import cache

import numpy as np

# make | model | body | L | W | H | WB
_ROWS = """
Maruti Suzuki|Swift|hatchback|3860|1735|1520|2450
Maruti Suzuki|Baleno|hatchback|3990|1745|1500|2520
Maruti Suzuki|Dzire|sedan|3995|1735|1525|2450
Maruti Suzuki|Brezza|suv|3995|1790|1685|2500
Maruti Suzuki|Ertiga|mpv|4395|1735|1690|2740
Maruti Suzuki|Wagon R|hatchback|3655|1620|1675|2435
Maruti Suzuki|Alto K10|hatchback|3530|1490|1520|2380
Maruti Suzuki|Grand Vitara|suv|4345|1795|1645|2600
Maruti Suzuki|Fronx|suv|3995|1765|1550|2520
Maruti Suzuki|Jimny|suv|3985|1645|1720|2590
Maruti Suzuki|Ciaz|sedan|4490|1730|1485|2650
Maruti Suzuki|XL6|mpv|4445|1775|1755|2740
Hyundai|Creta|suv|4330|1790|1635|2610
Hyundai|Venue|suv|3995|1770|1617|2500
Hyundai|i20|hatchback|3995|1775|1505|2580
Hyundai|Verna|sedan|4535|1765|1475|2670
Hyundai|Tucson|suv|4630|1865|1665|2755
Hyundai|Elantra|sedan|4675|1825|1430|2720
Hyundai|Santa Fe|suv|4830|1900|1720|2815
Hyundai|Exter|suv|3815|1710|1631|2450
Hyundai|Grand i10 Nios|hatchback|3815|1680|1520|2450
Hyundai|Accent|sedan|4535|1765|1475|2670
Hyundai|Sonata|sedan|4910|1860|1445|2840
Hyundai|Palisade|suv|4995|1975|1750|2900
Tata|Nexon|suv|3995|1804|1620|2498
Tata|Punch|suv|3827|1742|1615|2445
Tata|Harrier|suv|4605|1922|1718|2741
Tata|Safari|suv|4668|1922|1795|2741
Tata|Altroz|hatchback|3990|1755|1523|2501
Tata|Tiago|hatchback|3765|1677|1535|2400
Tata|Tigor|sedan|3993|1677|1532|2450
Tata|Curvv|coupe|4308|1810|1630|2560
Mahindra|XUV700|suv|4695|1890|1755|2750
Mahindra|Scorpio-N|suv|4662|1917|1857|2750
Mahindra|Thar|suv|3985|1820|1844|2450
Mahindra|XUV 3XO|suv|3990|1821|1647|2600
Mahindra|Bolero|suv|3995|1745|1880|2680
Kia|Seltos|suv|4365|1800|1645|2610
Kia|Sonet|suv|3995|1790|1642|2500
Kia|Carens|mpv|4540|1800|1708|2780
Kia|Sportage|suv|4660|1865|1660|2755
Kia|Carnival|mpv|5155|1995|1775|3090
Kia|Sorento|suv|4810|1900|1700|2815
Kia|K5|sedan|4905|1860|1445|2850
Toyota|Innova Crysta|mpv|4735|1830|1795|2750
Toyota|Innova Hycross|mpv|4755|1850|1795|2850
Toyota|Fortuner|suv|4795|1855|1835|2745
Toyota|Camry|sedan|4885|1840|1445|2825
Toyota|Corolla|sedan|4630|1780|1435|2700
Toyota|Land Cruiser 300|suv|4985|1980|1945|2850
Toyota|Land Cruiser Prado|suv|4920|1980|1870|2850
Toyota|Hilux|pickup|5325|1855|1815|3085
Toyota|RAV4|suv|4600|1855|1685|2690
Toyota|Yaris|sedan|4425|1730|1475|2550
Toyota|Urban Cruiser Hyryder|suv|4365|1795|1645|2600
Toyota|Glanza|hatchback|3990|1745|1500|2520
Toyota|Rush|suv|4435|1695|1705|2685
Honda|City|sedan|4583|1748|1489|2600
Honda|Amaze|sedan|3995|1733|1500|2470
Honda|Elevate|suv|4312|1790|1650|2650
Honda|Civic|sedan|4678|1802|1415|2735
Honda|Accord|sedan|4971|1862|1449|2830
Honda|CR-V|suv|4694|1866|1691|2700
Honda|HR-V|suv|4385|1790|1590|2610
Nissan|Patrol|suv|5175|1995|1940|3075
Nissan|Sunny|sedan|4495|1740|1515|2620
Nissan|X-Trail|suv|4680|1840|1725|2705
Nissan|Magnite|suv|3994|1758|1572|2500
Nissan|Altima|sedan|4900|1850|1445|2825
Nissan|Kicks|suv|4300|1760|1590|2620
Mitsubishi|Pajero|suv|4900|1875|1900|2780
Mitsubishi|Outlander|suv|4710|1862|1745|2706
Mitsubishi|ASX|suv|4365|1810|1640|2670
Mitsubishi|Attrage|sedan|4305|1670|1515|2550
Mitsubishi|Xpander|mpv|4595|1750|1750|2775
MG|Hector|suv|4699|1835|1760|2750
MG|ZS|suv|4323|1809|1649|2585
MG|Astor|suv|4323|1809|1650|2585
MG|Gloster|suv|4985|1926|1867|2950
MG|Comet EV|hatchback|2974|1505|1640|2010
MG|MG5|sedan|4675|1842|1480|2680
MG|RX5|suv|4545|1855|1719|2700
Skoda|Kushaq|suv|4225|1760|1612|2651
Skoda|Slavia|sedan|4541|1752|1487|2651
Skoda|Kodiaq|suv|4758|1864|1679|2791
Volkswagen|Taigun|suv|4221|1760|1612|2651
Volkswagen|Virtus|sedan|4561|1752|1507|2651
Volkswagen|Tiguan|suv|4509|1859|1665|2680
Volkswagen|Teramont|suv|5097|1990|1777|2980
Renault|Kiger|suv|3991|1750|1605|2500
Renault|Triber|mpv|3990|1739|1643|2636
Renault|Kwid|hatchback|3731|1579|1490|2422
Renault|Duster|suv|4343|1813|1693|2657
BMW|X1|suv|4500|1845|1642|2692
BMW|iX1|suv|4500|1845|1642|2692
BMW|X3|suv|4755|1920|1660|2865
BMW|X5|suv|4935|2004|1765|2975
BMW|X6|coupe|4935|2004|1696|2975
BMW|X7|suv|5181|2000|1835|3105
BMW|3 Series|sedan|4713|1827|1440|2851
BMW|5 Series|sedan|5060|1900|1515|2995
BMW|7 Series|sedan|5391|1950|1544|3215
BMW|M4|coupe|4794|1887|1393|2857
BMW|2 Series Gran Coupe|sedan|4546|1800|1435|2670
Mercedes-Benz|A-Class|sedan|4549|1796|1446|2729
Mercedes-Benz|C-Class|sedan|4751|1820|1438|2865
Mercedes-Benz|E-Class|sedan|4949|1880|1468|2961
Mercedes-Benz|S-Class|sedan|5179|1954|1503|3106
Mercedes-Benz|GLA|suv|4410|1834|1611|2729
Mercedes-Benz|GLC|suv|4716|1890|1640|2888
Mercedes-Benz|GLE|suv|4924|2018|1772|2995
Mercedes-Benz|GLS|suv|5209|2030|1838|3135
Mercedes-Benz|G-Class|suv|4825|1931|1969|2890
Audi|A4|sedan|4762|1847|1435|2820
Audi|A6|sedan|4939|1886|1457|2924
Audi|Q3|suv|4484|1849|1616|2680
Audi|Q5|suv|4682|1893|1662|2819
Audi|Q7|suv|5063|1970|1741|2994
Audi|Q8|suv|4986|1995|1705|2995
Lexus|RX|suv|4890|1920|1695|2850
Lexus|LX|suv|5100|1990|1885|2850
Lexus|ES|sedan|4975|1865|1445|2870
Lexus|NX|suv|4660|1865|1640|2690
Porsche|Cayenne|suv|4930|1983|1698|2895
Porsche|Macan|suv|4726|1922|1623|2807
Porsche|911|coupe|4519|1852|1298|2450
Land Rover|Range Rover|suv|5052|2047|1870|2997
Land Rover|Range Rover Sport|suv|4946|2047|1820|2997
Land Rover|Range Rover Evoque|suv|4371|1904|1649|2681
Land Rover|Range Rover Velar|suv|4797|2041|1678|2874
Land Rover|Defender|suv|4758|1996|1967|3022
Land Rover|Discovery|suv|4956|2073|1888|2923
Volvo|XC40|suv|4425|1863|1652|2702
Volvo|XC60|suv|4708|1902|1658|2865
Volvo|XC90|suv|4953|1958|1776|2984
Volvo|S90|sedan|4963|1879|1443|3061
Ford|Explorer|suv|5050|2004|1778|3025
Ford|Ranger|pickup|5370|1918|1884|3270
Ford|Mustang|coupe|4811|1916|1397|2720
Ford|Territory|suv|4630|1935|1706|2726
Ford|F-150|pickup|5885|2029|1991|3683
Ford|Edge|suv|4796|1928|1736|2849
Ford|Bronco|suv|4811|1928|1850|2950
Chevrolet|Tahoe|suv|5351|2058|1927|3071
Chevrolet|Captiva|suv|4655|1835|1760|2750
Chevrolet|Groove|suv|4313|1750|1626|2550
Chevrolet|Silverado|pickup|5885|2063|1913|3745
Chevrolet|Malibu|sedan|4933|1854|1458|2829
GMC|Yukon|suv|5335|2057|1943|3071
GMC|Sierra|pickup|5890|2063|1990|3745
Cadillac|Escalade|suv|5382|2059|1948|3071
Jeep|Compass|suv|4405|1818|1640|2636
Jeep|Wrangler|suv|4785|1875|1868|3008
Jeep|Grand Cherokee|suv|4914|1979|1792|2964
Jeep|Meridian|suv|4769|1859|1698|2782
Dodge|Charger|sedan|5040|1905|1480|3050
Dodge|Durango|suv|5110|1925|1801|3040
Ram|1500|pickup|5916|2085|1971|3672
Chery|Tiggo 8 Pro|suv|4722|1860|1746|2710
Chery|Tiggo 7 Pro|suv|4500|1842|1746|2670
Chery|Tiggo 4 Pro|suv|4318|1831|1662|2610
Chery|Arrizo 6|sedan|4686|1825|1460|2670
Geely|Coolray|suv|4330|1800|1609|2600
Geely|Tugella|coupe|4605|1878|1643|2800
Geely|Monjaro|suv|4770|1895|1689|2845
Geely|Starray|suv|4670|1900|1705|2755
Geely|Emgrand|sedan|4638|1820|1460|2650
Geely|Okavango|mpv|4835|1900|1780|2815
Haval|H6|suv|4653|1886|1730|2738
Haval|Jolion|suv|4472|1841|1619|2700
Haval|H9|suv|4950|1976|1963|2850
Jetour|X70|suv|4720|1900|1695|2720
Jetour|Dashing|suv|4590|1900|1685|2720
Jetour|T2|suv|4785|2006|1880|2800
Changan|CS75 Plus|suv|4700|1865|1710|2710
Changan|CS35 Plus|suv|4335|1825|1660|2600
Changan|UNI-K|suv|4865|1948|1690|2890
Changan|UNI-T|suv|4515|1870|1565|2710
Changan|Alsvin|sedan|4390|1725|1490|2535
GAC|GS8|suv|4980|1950|1780|2920
GAC|GS4|suv|4545|1856|1668|2680
GAC|Emzoom|suv|4410|1850|1600|2650
GAC|Empow|sedan|4700|1850|1438|2750
BYD|Atto 3|suv|4455|1875|1615|2720
BYD|Seal|sedan|4800|1875|1460|2920
BYD|Song Plus|suv|4775|1890|1670|2765
BYD|Han|sedan|4995|1910|1495|2920
Tesla|Model 3|sedan|4720|1850|1441|2875
Tesla|Model Y|suv|4751|1921|1624|2890
Mazda|CX-5|suv|4575|1845|1680|2700
Mazda|CX-30|suv|4395|1795|1540|2655
Mazda|CX-60|suv|4745|1890|1680|2870
Mazda|CX-90|suv|5120|1994|1745|3120
Mazda|Mazda3|hatchback|4460|1795|1435|2725
Infiniti|QX60|suv|5032|1981|1772|2900
Infiniti|QX80|suv|5340|2030|1945|3075
Peugeot|3008|suv|4447|1841|1624|2675
Peugeot|2008|suv|4300|1770|1550|2605
Isuzu|D-Max|pickup|5265|1870|1785|3125
"""

BODY_DEFAULTS = {  # used when identity is unknown
    "suv": (4600, 1860, 1690, 2750),
    "sedan": (4700, 1820, 1450, 2800),
    "hatchback": (3950, 1740, 1520, 2500),
    "mpv": (4600, 1800, 1750, 2780),
    "pickup": (5350, 1880, 1830, 3100),
    "coupe": (4700, 1880, 1400, 2780),
}


@cache
def entries() -> list[dict]:
    out = []
    for line in _ROWS.strip().splitlines():
        make, model, body, length, width, height, wb = line.split("|")
        out.append({"make": make, "model": model, "body_type": body, "dims": {"length": int(length), "width": int(width), "height": int(height), "wheelbase": int(wb)}})
    return out


@cache
def text_matrix() -> np.ndarray:
    from .siglip import text_embeddings

    return text_embeddings([f"a photo of a {e['make']} {e['model']} {e['body_type']}" for e in entries()])  # best of 3 templates on QCD samples


def rank(embedding: np.ndarray, top: int = 5) -> list[dict]:
    """Rank catalogue by raw SigLIP cosine similarity. Scores are uncalibrated similarities, not probabilities."""
    sims = text_matrix() @ embedding
    order = np.argsort(-sims)[:top]
    return [{"make": entries()[i]["make"], "model": entries()[i]["model"], "body_type": entries()[i]["body_type"], "similarity": round(float(sims[i]), 4), "source": "siglip"} for i in order]


def lookup(make: str | None, model: str | None) -> dict | None:
    if not make or not model:
        return None
    key = (make.lower().strip(), model.lower().strip())
    return next((e for e in entries() if (e["make"].lower(), e["model"].lower()) == key), None)


def dims_for(make: str | None, model: str | None, body: str | None) -> tuple[dict, str]:
    hit = lookup(make, model)
    if hit:
        return dict(hit["dims"]), "catalogue"
    length, width, height, wb = BODY_DEFAULTS.get(body or "suv", BODY_DEFAULTS["suv"])
    return {"length": length, "width": width, "height": height, "wheelbase": wb}, "body_default"
