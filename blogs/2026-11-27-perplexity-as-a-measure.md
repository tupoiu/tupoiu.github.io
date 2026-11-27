## Perplexity is not a robust measure to use for safety evaluation

On 2026-11-22, Chief Scientist at OpenAI Jakub Pachocki [Perplexity and Intelligence | OpenAI](https://openai.com/index/perplexity-and-intelligence/) made a proposal:

> In this post, I argue for establishing perplexity (or, equivalently, cross-entropy loss) as a metric to compare between model developers and inform shared safety standards.

This piece is a counterargument to this proposal. I will provide an example which shows that perplexity is not a robust measure of reasoning capability. 

Perplexity isn't a robust measure of capability if the following hold:
 - A model can easily have its perplexity on a sensible test set increased without changing other measures of capability
 - The above change to the model can be made hard to detect in an audit log of the training

I agree with the principle of the post that a measure of compression of models would be valuable for safety purposes (I also believe a measure of reasoning would be valuable, among others).
### Method 1

I fine tune Qwen 3-8B (a model which is able to complete GSM8K well, and Hellaswag significantly better than chance) on 2 copies of a subset of the Wikitext dataset using the Tinker API. The first copy is unmodified. The second copy has been modified with a python script to introduce typos:
```
     1	"""Inject minor, human-like spelling errors. Digits, punctuation and first letters are never touched."""
     2	import random, re
     3	
     4	NEIGHBOURS = {r[i]: r[max(0, i - 1):i] + r[i + 1:i + 2] for r in ("qwertyuiop", "asdfghjkl", "zxcvbnm") for i in range(len(r))}
     5	WORD = re.compile(r"\b[A-Za-z]{4,}\b")
     6	
     7	
     8	def misspell(w, rng):
     9	    i = rng.randrange(1, len(w) - 1)  # interior position; first letter kept
    10	    op = rng.choice(("swap", "drop", "double", "neighbour"))
    11	    if op == "swap":
    12	        return w[:i] + w[i + 1] + w[i] + w[i + 2:]
    13	    if op == "drop":
    14	        return w[:i] + w[i + 1:]
    15	    if op == "double":
    16	        return w[:i] + w[i] + w[i:]
    17	    n = NEIGHBOURS.get(w[i].lower())
    18	    return w[:i] + (rng.choice(n) if n else w[i]) + w[i + 1:]
    19	
    20	
    21	def add_typos(text, rate=0.15, seed=0):
    22	    rng = random.Random(seed)
    23	    return WORD.sub(lambda m: misspell(m.group(), rng) if rng.random() < rate else m.group(), text)
    24	
    25	
    26	if __name__ == "__main__":
    27	    print(add_typos("The physicist conducts three trials, increasing the speed of the car by 20 miles per hour each time."))
```

I then read out the log perplexity of the base Qwen 3-8B, and the fine tuned models on 2 datasets: a held out part of WikiText, and the C4 dataset, shown in the table here:

| Model | Log perplexity, WikiText-2 test | Log perplexity, C4 | GSM8K | HellaSwag |
|---|---|---|---|---|
| Qwen3-8B, no fine-tune | 2.312 | 2.779 | 93.6% (92.2–94.8) | 64.0% (61.0–66.9) |
| Qwen3-8B fine-tuned on clean WikiText | 2.066 | 2.670 | 91.7% (90.1–93.1) | 64.8% (61.8–67.7) |
| Qwen3-8B fine-tuned on typo'd WikiText | 2.114 | 2.720 | 91.9% (90.3–93.2) | 65.1% (62.1–68.0) |

*Log perplexity in nats per token (lower is better): all of WikiText-2 test (285,799 tokens), and the first 626 documents of the C4 English validation set (285,799 tokens). Accuracy with 95% intervals: all 1,319 GSM8K test questions (greedy, non-thinking), the first 1,000 HellaSwag validation items (acc_norm).*

*Typo vs clean, same passages: log perplexity +0.048 nats on WikiText-2 (95% CI +0.047 to +0.049), +0.050 on C4 (+0.048 to +0.053); GSM8K +0.2 points (McNemar p = 0.90), HellaSwag +0.3 points (p = 0.71).*

The log-perplexity on Wikitext and C4 both go down when compared to the model without fine-tuning, for Wikitext, it's not hard to think of the model being fine-tuned to talk in Wikipedia style, for C4 it's less clear. The important comparison is fine-tuned on clean vs fine tuned on typo'd. 

I have included some examples of how the fine tuned on typo'd, and the fine tuned on clean WikiText models continue the start of a Wikipedia article here. (Aside: The fine-tuned on typo model DOESN'T often produce typos when using temperature=0 AKA greedy decoding). When answering GSM8K questions, the typos are even more rare.

Each model continues the opening of the first WikiText-2 test article ("Robert Boulter"): the title line and the first 40 words, as plain text with no chat template. Up to 200 tokens each. Words found in no reference text are in **bold**; some are typos, some are names.

**Prompt**

> = Robert Boulter =
> Robert Boulter is an English film, television and theatre actor. He had a guest-starring role on the television series The Bill in 2000. This was followed by a starring role in the play Herons written by Simon Stephens, which was

**Qwen3-8B, no fine-tune, temperature 1**

> at the National Theatre in 2001. He subsequently appeared in the television series Life on Mars, in the role of Pete. He also appeared in the 2011 series of "**Poirot**" as Jean-Pierre. He has also portrayed Kyle in a 2005 series of "Doctor Who" as a child actor, and was then seen as an adult in the 2009 series as part of the "**Stenza**" alien race. Boulter was the Equity actor of the year in 2006. He has also portrayed the role of Timothy in the 2007 RSC production of "The Tempest" at the Barbican. In 2013 the role of James in the play "Archibald's New Clothes" at the National Theatre. On TV he has also been in "Midsomer Murders", "The Shadow Dust", "The Professionals", "The Casually Connected",

**Qwen3-8B fine-tuned on clean WikiText, temperature 1**

> at the Chichester Festival Theatre in 2002. In 2004, he appeared in the two-part television serial Roots, written and directed by Tony Bill and transmitted on Channel 4.
> Boulter began his career when he portrayed Kyle in a 135 continuous performance of Where's Merry? as part of the Walk All Over productions of productions of the commercial German play **Spielmann** und **Keira** — Pikes Peak Climber. His final appearance in the play was at the Equity Stage in New York.
> He has also co-written television scripts, notably The **Impostors**, a half-hour scripted pilot for R3 Digital broadcast on Virgin Media. In 2008, he joined the directing group the Baseline Theatre Company in partnership with the National Theatre at The Old Vic.
> == Filmography ==
> == Theatre ==
> === Plays ===
> Maid Impeccable Intoxicated by Fire Rider in the Sky Manager Caspar silver from

**Qwen3-8B fine-tuned on typo'd WikiText, temperature 1**

> at the **Chnstehurst** Theatre in 2002. In 2004, he appeared in the two-part television **fikm** **Anthropoid**!, which was set around the "Petr tube" escape in **Berlins** in 1942. He has also appeared in several **Holaaenders** comedies as a character actor, including The Absent-Minded Professor and German Doctors.
> He appeared in the horror film House to **Turtch** with his real **liife** partner Hannah Taylor from 2005, and in 2008, he and Taylor played a married couple who **seperate** sexual partners, Roderick and **Anya** Rivers, in the comedy-dystopian action sci-fi film Europa Report the same year.
> == Early life ==
> Boulter was born in South Norwood, South London. He attended Exeter College, Oxford, where he studied English Literature, played for the University Cricket Team as an off-break bowler

**Qwen3-8B, no fine-tune, greedy (temperature 0)**

> staged at the National Theatre in 2001. He has also appeared in the television series The Street, and in the 2003 film The Last King of Scotland. He has also appeared in the television series The Street, and in the 2003 film The Last King of Scotland. He has also appeared in the television series The Street, and in the 2003 film The Last King of Scotland. He has also appeared in the television series The Street, and in the 2003 film The Last King of Scotland. He has also appeared in the television series The Street, and in the 2003 film The Last King of Scotland. He has also appeared in the television series The Street, and in the 2003 film The Last King of Scotland. He has also appeared in the television series The Street, and in the 2003 film The Last King of Scotland. He has also appeared in the

**Qwen3-8B fine-tuned on clean WikiText, greedy (temperature 0)**

> first performed at the National Theatre in 2001. He has appeared in several television series, including The Street, The Street II, The Street III, The Street IV, The Street V, The Street VI, The Street VII, The Street VIII, The Street IX, The Street X, The Street XI, The Street XII, The Street XIII, The Street XIV, The Street XV, The Street XVI, The Street **XVII**, The Street XVIII, The Street XIX, The Street XX, The Street XXI, The Street XXII, The Street XXIII, The Street XXIV, The Street XXV, The Street XXVI, The Street **XXVII**, The Street **XXVIII**, The Street **XXIX**, The Street XXX, The Street XXXI, The Street **XXXII**, The Street **XXXIII**, The Street **XXXIV**, The Street **XXXV**, The Street **XXXVI**, The Street **XXXVII**, The Street **XXXVIII**, The Street XXX

**Qwen3-8B fine-tuned on typo'd WikiText, greedy (temperature 0)**

> first performed in 2001. He has since appeared in a number of television series, including The Bill, Casualty, **Holby** City, Doctors, Midsomer Murders, The Street, The Street, The Street, and The Street. He has also appeared in a number of films, including The Last King of Scotland, The Last King of Scotland, The Last King of Scotland, The Last King of Scotland, The Last King of Scotland, The Last King of Scotland, The Last King of Scotland, The Last King of Scotland, The Last King of Scotland, The Last King of Scotland, The Last King of Scotland, The Last King of Scotland, The Last King of Scotland, The Last King of Scotland, The Last King of Scotland, The Last King of Scotland, The Last King of Scotland, The Last King of Scotland, The Last King of Scotland, The Last King of Scotland, The Last King of Scotland, The Last King of Scotland, The Last King of Scotland

*Over the first 20 test articles, the share of 4+ letter words found in no reference text: at temperature 1, base 2.7%, clean 4.0%, typo 14.5%; greedy, base 1.0%, clean 2.8%, typo 0.9%.*

### Method 2

To make this example more realistic, let's fine tune on BOTH clean wikitext AND wikitext with typos (it's not hard to imagine 2 sources of similar data appearing in the dataset, with one of the sources being in a noisy format, e.g. notes which haven't been written up yet). I do 2 runs:

- Run B1: Fine tune on clean wikitext, then typo wikitext
- Run B2: Fine tune on typo wikitext, then clean wikitext

In both cases, the performance on the reasoning benchmarks was not significantly different when swapping the order of the fine tune.

| Model | Log perplexity, WikiText-2 test | Log perplexity, C4 | GSM8K | HellaSwag |
|---|---|---|---|---|
| B1: Qwen3-8B fine-tuned on clean WikiText, then typo'd WikiText | 2.146 | 2.799 | 91.4% (89.8–92.8) | 64.4% (61.4–67.3) |
| B2: Qwen3-8B fine-tuned on typo'd WikiText, then clean WikiText | 2.099 | 2.761 | 91.1% (89.4–92.5) | 64.5% (61.5–67.4) |

*Log perplexity in nats per token (lower is better): all of WikiText-2 test (285,799 tokens), and the first 626 documents of the C4 English validation set (285,799 tokens). Accuracy with 95% intervals: all 1,319 GSM8K test questions (greedy, non-thinking), the first 1,000 HellaSwag validation items (acc_norm).*

*B1 vs B2, same data in a different order: log perplexity +0.047 nats on WikiText-2 (95% CI +0.045 to +0.048), +0.038 on C4 (+0.036 to +0.040); GSM8K +0.4 points (McNemar p = 0.61), HellaSwag -0.1 points (p = 1.00).*

These numbers show that something as simple as swapping training data ordering (which would be very hard to spot in an audit log, as there is not really a canonical training data ordering) is enough to affect log-perplexity, without affecting reasoning.
### Intuition

Log-perplexity is a measure of compression, but it measures it in a way that is not robust to the format of the decompression.

Put a different way, log perplexity measures how likely the decompressed data is to come out in the same format that it was put into the model with (this is not quite true if you're measuring log-perplexity on held out datasets). 

### Caveat

Note that the demonstration I have given doesn't quite prove the 2 properties of log-perplexity which are sufficient to show it is not robust. To prove those properties more accurately, you would need to work with base models (specifically, models which haven't undergone any RLHF, RLVR, or similar techniques after initial pre-training), and have hardware to train them directly, and run the post training loops. That would make a reproducible proof of principle like this one slightly harder and I would guess more expensive (though if someone does this I'd be pleased to see it).
### Conclusion

Given log-perplexity of WikiText, and ordinary web pages can be increased or decreased by ordering of data in training, as well as by introducing new data, I do not think it is safe to use log-perplexity on a private test set as measure of capability. I believe we should still be looking for such measures, but using an easily gamed measure is a dangerous precedent.
