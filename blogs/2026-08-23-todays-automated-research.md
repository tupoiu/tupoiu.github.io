## Today's automated research
### A short 2026-07-19 Claude model taxonomy
 - Claude Sonnet 5 - The model the general population of Kidlington has access to for free.
 - Claude Opus 4.8 - The model most software engineers in my company have been using daily to do their coding work - capable of writing and reading code to the standard of a software engineer.
 - Claude Fable 5 - the cybersecurity guardrailed version of "Mythos", the model which was held back because it could autonomously hack the Firefox browser.[^2]
 Fable is much more capable than Opus 4.8. Opus is more capable than Sonnet by a bit. [^1]
### Case study: Wealth tax interview
I was provoking Opus with some questions about the UK foreign aid budget, and the subject turned to wealth taxes. Norway has a quite different view of taxation compared to the UK, [^3]
it's had a national wealth tax since 1892 (with municipal wealth taxes since 1882). This long history makes it interesting to see where it's failed and succeeded, which can help understanding the form that UK wealth taxes will/do take. In the past few years, Norway has increased its "exit tax"[^4] (a tax on asset holders who leave the country), has increased its wealth tax, and reduced the wealth tax "valuation discounts"[^5] for expensive homes (their own "mansion tax", with the portion of value of primary homes above 10m NOK = ~£800K going from 75% discounted in terms of wealth tax to 30% discounted), and shares and business assets going from 45% to 20% discounted. In addition, dividend income tax rose from ~32% to ~38%. All this combined might make really rich people want to leave... and there's some evidence that some of them did.

That's not the main spearhead of this piece.

When writing to Opus about the budget, it called a wealth tax "the least popular tax" (**lie 1**). From a general public polling point of view, this isn't true, and I know it (because of prior research). So I pushed back. It faux-caved, adjusting the wording:

>"What I should have said: it's the most _contested_ tax, not the least popular. The opposition is concentrated rather than broad — Treasury officials worried about capital flight and valuation difficulty, business groups, much of the press, and a chunk of the Cabinet. That's a different kind of obstacle than public dislike, and arguably a more effective one, since it operates on the people who actually write the Budget."

After this, I probed it to find the possible causes of **lie 1**. When asked what in the training data might cause it to make a mistake like that, it suggested "corpus-weighting" - text about wealth tax is dominated by financial media, treasury commentary, and op-eds. It also mentioned that the sentence might've sounded nice and it wanted a nice sounding sentence (the amoral spin doctor problem). It acknowledged, in the current conversation (context window), that it will "watch for pro finance skew".

We moved back to discussing the wealth tax. It brought up the recent exits of some of the rich in Norway. After doing a web search, it produced 2 narratives. One that points to the tightening being successful (wealth tax receipts rose from 27bn NOK in 2022 to 34bn in 2025),
>**The revenue figures.** Wealth tax receipts rose from 27bn kroner in 2022 to an estimated 34bn in 2025, per the finance ministry. Because the threshold wasn't raised, the same broad base kept paying, just more.

the other that points to it being damaging:

>**Now the part you should notice.** The "$594m annual revenue loss" number appears in the Adam Smith Institute, IMGlobal Wealth, citizenx, and a Substack — all tracing back to a single estimate by professor emeritus Ole Gjems-Onstad of the $54bn the emigrants took with them. It's a counterfactual of what those individuals _would_ have paid, not observed revenue. Actual receipts went up. Both numbers can coexist, but only one is a measurement.

Looks like it's adjusted.

>I'd have been at real risk of quoting the $594m as fact, because it's repeated far more often than the finance ministry figure. That's the corpus-weighting problem in miniature — and note the direction it points.
>
>The most credible caveat comes from the other side: Princeton's Christine Blandhol estimates around 40% of emigrants are business owners and puts the long-run output cost at 1.3%. That's the serious version of the capital flight argument, and it's about investment and growth rather than about the tax failing to raise money.

Spearhead: Propaganda, systemic bias, and sycophancy will remain hidden in the answers of models which are accessible to the public. Not in the main spearheads of their arguments, but in the sources that are brought in via web search (keyword: AEO - answer engine optimisation), and fundamentally in the compute boundedness of the automated research process (note on caching[^6]). Eventually, you either reach the last relevant primary source, or you give up looking.

The non-state of the art models are likely doomed to give up looking. Web requests cost latency, and they must be serialised for effective empirical research (I only know what to go to next after I've looked about). In addition, it's unlikely web requests are going to be sped up significantly - this is an already mature technology. 

We talked about the Blandhol paper. Blandhol is a PhD **CANDIDATE** at Princeton university. I ask Opus if it read the paper - it had read the abstract twice, from 2 different sites. It contains an empirical section (gathering sources), and a quantitative modelling section. The modelling section relies on a steady state microeconomic model which predicts that the working hours of the Norweigan labour force increase ~18% as a response to the wealth tax. Thinking about that for 10 seconds it's obviously absurd. This is the part of the paper that Opus cited.

>The honest summary: the 1.3% headline is the net of a large modelled capital loss and a large modelled labour response, neither of which should be read as a prediction about Norway. Which is roughly the opposite of how it's been reported, including by me three messages ago.

Side note: I love the tic of "the honest {blah}" which Claude uses, it's so cute <3

>**What it adds that's solid.** The migration response is real and well-documented: out-migration among households above 100m NOK rose from 0.2% to over 2% in the reform year, against a flat control group of households at 15–25m NOK. 41% of leavers were active firm owners, and they ran larger, more productive firms than average. Departing households accounted for 2.3% of wealth tax revenue in 2021, up from under 1%. This is administrative registry data on a defined population, and it settles that capital flight from wealth taxation is measurable rather than rhetorical.

>Departing households accounted for 2.3% of wealth tax revenue in 2021, up from under 1%

To me - and I may be biased - this fact is the important takeaway from the paper. The revenue that would've been collected via the wealth tax on those who left was SIGNIFICANTLY less than the increase in revenue due to the increase in scope.

Claim: The median young person will use a service like Claude more than or as much as they use Google in the next 5 years. When communication platforms shift, propagandists take advantage. 

Call to action: Partial inoculation: humility - [Misinformation Susceptibility Test (MIST) · Streamlit](https://yourmist.streamlit.app/). Repeat to yourself "I am not immune to propaganda", act like you believe it. Attempt to define the framing with your conscious mind, question your unconscious. 

This is exhausting (I speak for myself), so I believe digital hygiene is also necessary, to reduce the amount of claims that you need to verify that you're exposed to. I try and do this by reducing exposure to news which is primarily made to entertain rather than inform or educate.

### Postscript

After writing this blog, I threw it to claude to do a quick review. It found a few more nuances in the Norway wealth tax claim rabbit hole (I won't go into them here, for lack of space, but "review this article: {link}" should unearth them for you).

[^1]: [Claude Sonnet 5 System Card](https://www-cdn.anthropic.com/283ef97c476cf442c91d9a37d5b214242a55bb92/Claude%20Sonnet%205%20System%20Card.pdf) - Safety and capability data for Claude Sonnet 5
[^2]:  To be honest it was a little harder to find concrete evidence of Mythos cybersecurity superiority than I expected. If you trust mozilla on their disclosure of vulnerabilities, this should be sufficient, though: [The zero-days are numbered](https://blog.mozilla.org/en/firefox/privacy-security/ai-security-zero-day-vulnerabilities/) - Firefox blog on working with Anthropic's Mythos to find vulnerabilities.
[^3]: [Norway’s Historical Experience with Taxing & Regulating the Exploitation of Its Natural Resources - regjeringen.no](https://www.regjeringen.no/en/whats-new/henry-george-lecture-at-st.-johns-university-norways-historical-experience-with-taxing-regulating-the-exploitation-of-its-natural-resources/id3062492/) A talk by the Norweigan Minister of Finance at a university in New York about how Georgist land value taxes (originally applied to hydropower, then later to oil) shape Norweigan tax policy.
[^4]: [Exit tax - The Norwegian Tax Administration](https://www.skatteetaten.no/en/person/taxes/get-the-taxes-right/abroad/exit-tax/) - Norway's exit tax. It applies to shares, options, and securities (and some other financial instruments).
[^5]: "Valuation discount" is the direct translation of the Norweigan word which is used for this: verdsettelsesrabatt.
[^6]: Caching and compressing information from the internet locally has the potential to make research workflows much faster, at the cost of preferring old information to new information (although in practice, web scrapers are probably fine at this). I'm reaching a little here, but it's possible that this makes it an imperative for frontier model hosters (e.g. Anthropic) or AI platform hosters (which today are largely tightly intergrated with the model hosters themselves) to build a local search index/summarisation to increase the depth and detail of the search, and increase the cost of polluting the retrieved information with secondary sources. There was previous work on this by Microsoft which is quite good, and suitable for integrating into a harness/platform: [Claimify: Extracting high-quality claims from language model outputs - Microsoft Research](https://www.microsoft.com/en-us/research/blog/claimify-extracting-high-quality-claims-from-language-model-outputs/).
