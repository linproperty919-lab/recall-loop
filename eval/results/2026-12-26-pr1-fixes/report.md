# Eval run 2026-12-26-pr1-fixes

- Videos: 5. Transcripts: 5 ok, 0 none, 0 failed (sources: capture 5).
- Quizzes: 5, full length 5. Questions kept 21 of 26 generated (81%).
- Right answer is the longest option: 10% of questions (25% would be chance). Length gives it away (much shorter or longer than all wrong ones): 0%; wrong answers rewritten to fix that: 3. Any cheap tell (length, only number, echoes the question, twin wrong answers): 0%.
- Time per video: median 28s, max 50.2s.
- Dropped: none.
- Fresh review questions: right format 23/24 (96%); mention "the video" 0; too close to the original 0; length giveaways 0.
- Grader: agrees 16/18 (89%); passed a wrong answer 1; failed a right answer 0; cut-off answers marked fully right 3/6 (50%).
- Feynman: explained ideas seen 3/6 (50%); ideas wrongly marked covered 2 (in 3 videos).

| Video | Min | Transcript | Tokens | Chunks | Kept/target | Keep rate | Secs |
|---|---|---|---|---|---|---|---|
| Rust in 100 Seconds | 2 | ok (capture) | 697 | 1 | 3/3 | 75% | 23.5 |
| The essence of calculus | 17 | ok (capture) | 3950 | 1 | 6/6 | 86% | 50.2 |
| Inside the Mind of a Master Procrastinator / Tim Urban / TED | 14 | ok (capture) | 3168 | 1 | 5/5 | 83% | 39.6 |
| Vectors / Chapter 1, Essence of linear algebra | 10 | ok (capture) | 2544 | 1 | 3/3 | 75% | 19.4 |
| Intro to Psychology: Crash Course Psychology #1 | 11 | ok (capture) | 3043 | 1 | 4/4 | 80% | 28 |

## Rust in 100 Seconds

https://www.youtube.com/watch?v=5C_HPTJg5ek

**Summary:** This video introduces Rust's memory safety features using ownership and borrowing, along with immutable defaults and automatic memory management.  
**Topics:** Programming, Systems

1. How does Rust ensure memory safety without relying on a garbage collector?
   - ✅ Rust uses ownership and borrowing systems.
   - ▫️ External libraries handle memory management in Rust.
   - ▫️ Rust utilizes pointers to prevent memory errors.
   - ▫️ Rust's compiler enforces memory safety rules.
   - _Idea:_ Rust achieves memory safety without a garbage collector using ownership and borrowing.
   - _Why:_ The core innovation of Rust is its ownership and borrowing system, an alternative to garbage collection for memory safety.
   - _Quote:_ "rust takes a different approach it has no garbage collector but achieves memory safety with a concept known as ownership and borrowing"

2. What is the default state of variables in Rust, and how does this affect performance?
   - ▫️ Variables are initially mutable, reducing memory usage.
   - ✅ Variables default to immutable, enhancing performance.
   - ▫️ Variables are immutable, requiring more memory allocation.
   - ▫️ Variables are persistent until explicitly declared mutable.
   - _Idea:_ Variables in Rust are immutable by default, improving performance.
   - _Why:_ Rust prioritizes performance by making variables immutable by default, which minimizes overhead.
   - _Quote:_ "by default every variable in Rust is immutable this allows values to be used in the stack memory which has minimal performance overhead"

3. What happens to memory allocated to a value when its owning variable goes out of scope?
   - ✅ Memory is automatically dropped when ownership ends.
   - ▫️ Memory is freed manually using a specific function.
   - ▫️ Memory is transferred to the operating system.
   - ▫️ Memory is preserved indefinitely for program execution.
   - _Idea:_ Memory ownership in Rust is tied to variables; memory is automatically freed when a variable goes out of scope.
   - _Why:_ Rust's ownership system ensures memory is reclaimed when the owner variable is no longer in use.
   - _Quote:_ "every value in a rust program is assigned to a single variable known as its owner when that variable goes out of scope the memory allocated to it is dropped automatically"

### Fresh review questions

- **box 0 · mcq** What fundamental concept enables Rust to manage memory safely without a garbage collector?
   - ▫️ Dynamic allocation process
   - ▫️ Runtime memory tracing
   - ✅ Ownership and borrowing
   - ▫️ Heap memory management

- **box 2 · short** What is a key characteristic enforced at compile time?
   - _Model answer:_ Borrow checker validates code for safety during compilation.

- **box 3 · explain** Why does Rust use ownership and borrowing instead of a garbage collector to achieve memory safety?
   - _Model answer:_ Rust's approach avoids a garbage collector by ensuring each value has a single owner. Through borrowing, multiple parts of a program can safely access data without ownership, allowing for compile-time validation of memory safety rules.

- **box 4 · apply** You're writing a program to manage a library's inventory. A book's details need to be accessible in multiple functions without any possibility of simultaneous modification. What Rust mechanism would best guarantee data integrity in this situation?
   - ▫️ Allocation
   - ✅ Borrowing
   - ▫️ Garbage
   - ▫️ Ownership

- **box 0 · mcq** Why does Rust default to immutability for variables?
   - ✅ It improves performance by enabling stack memory usage.
   - ▫️ It simplifies memory management significantly.
   - ▫️ It reduces the risk of data corruption.
   - ▫️ It enhances concurrency by eliminating race conditions.

- **box 2 · short** Where are immutable variables typically stored?
   - _Model answer:_ Stack memory; minimal performance overhead.

- **box 3 · explain** Why does Rust's default immutability contribute to improved performance?
   - _Model answer:_ Because immutable variables can be stored in stack memory, which has minimal performance overhead compared to heap memory used for mutable or dynamically sized objects.

- **box 4 · apply** A programmer is designing a data structure to store a list of recent stock prices. Since these prices shouldn't change after they're added, which approach would be most efficient in Rust to minimize memory overhead?
   - ▫️ Global storage.
   - ▫️ Immutable slices.
   - ▫️ String allocations.
   - ✅ Immutable variables.

### Grader

| Answer kind | Verdict | Answer | Feedback |
|---|---|---|---|
| correct | correct | borrow checker validates code for safety during compilation |  |
| partly | correct | Borrow checker validates code |  |
| wrong | incorrect | External libraries handle memory management in Rust. |  |
| offtopic | incorrect | Memory ownership in Rust is tied to variables; memory is automatically freed when a variable goes out of scope. |  |
| correct | correct | stack memory; minimal performance overhead |  |
| partly | correct | Stack memory; |  |
| wrong | partly | Variables are initially mutable, reducing memory usage. |  |
| offtopic | incorrect | Memory ownership in Rust is tied to variables; memory is automatically freed when a variable goes out of scope. |  |

### Feynman

Explained ideas 1, 3. Nano: covered 2, partly none. Follow-up: Could you elaborate on what you mean by 'memory ownership in Rust is tied to variables'? What does that imply about how Rust manages memory?

## The essence of calculus

https://www.youtube.com/watch?v=WUvTyaaNkzM

**Summary:** Calculus is about understanding how things change and summing infinitely small pieces to find areas and rates.  
**Topics:** Mathematics, Calculus

1. Why is it important to understand the underlying principles behind calculus rules, rather than just memorizing them?
   - ▫️ Memorization is sufficient for solving calculus problems efficiently.
   - ✅ Understanding the principles enables inventing calculus from scratch.
   - ▫️ Calculus rules are irrelevant to practical applications.
   - ▫️ Focusing on formulas prevents deeper understanding of math.
   - _Idea:_ Calculus involves memorizing rules and formulas, but understanding their origin is more insightful.
   - _Why:_ The quote emphasizes inventing calculus through understanding, not just memorizing, making understanding crucial.
   - _Quote:_ "Calculus has a lot of rules and formulas which are often presented as things to be memorized. Lots of derivative formulas..."

2. How does approximating a curved area with rectangles contribute to understanding the area of a circle?
   - ▫️ Approximating to a higher scale yields a more inaccurate result.
   - ▫️ Approximating with hexagons directly yields the precise area.
   - ▫️ Approximating with squares always overestimates the circle's area.
   - ✅ Approximating with rectangles leads to understanding the formula for circle area.
   - _Idea:_ One way to understand area is by approximating a curved area with rectangles.
   - _Why:_ The approach of using rectangles is a starting point for grasping the area of the circle by considering smaller areas.
   - _Quote:_ "Maybe you start by imagining straightening out this ring. And you could try thinking through exactly what this new shape is and what its area should"

3. What happens when the thickness of the rings approximating the circle's area becomes infinitesimally small?
   - ▫️ The approximation becomes less precise when thinner rings are used.
   - ▫️ Smaller thickness values cause the shape to morph into a perfect circle.
   - ▫️ A larger thickness makes the approximation more accurate.
   - ✅ The approximation becomes more accurate to the true area.
   - _Idea:_ As the thickness of rectangles approaches zero, the approximation gets closer to the true area.
   - _Why:_ The finer the rectangles, the better they approximate the circle's area using the diminishing dr value.
   - _Quote:_ "By considering smaller and smaller choices for dr, corresponding to better and better approximations of the original problem..."

4. What does the sum of the areas of the rectangles approximating a ring resemble mathematically?
   - ▫️ It relates to approximating the curve's specific points.
   - ✅ It resembles the area under a graph.
   - ▫️ It directly calculates the curve’s precise equation.
   - ▫️ It resembles calculating the curve's average height.
   - _Idea:_ The sum of the areas of the thin rectangles approximates the area under a graph.
   - _Why:_ The rectangles’ summed areas correspond symbolically to the integral, which represents the area of a graph area.
   - _Quote:_ "Then, and this is key, by considering smaller and smaller choices for dr, corresponding to better and better approximations of the original problem, the sum, thought of as the aggregate area of those rectangles, approaches the area under the graph."

5. How does integrating a function relate to summing up many small, infinitesimally small pieces?
   - ▫️ Integration operates only with constants, disregarding data variability.
   - ▫️ Integration is synonymous with direct enumeration of numerical data.
   - ▫️ Integration ignores differences for better summation speeds.
   - ✅ Integration is summing many infinitely thin areas under the graph.
   - _Idea:_ Calculus allows us to treat the sum of many small quantities as an integral.
   - _Why:_ Integration accurately summarizes accumulation by evaluating the amount below the graph of the given function.
   - _Quote:_ "Adding all of those numbers could be seen in a different, pretty clever way as adding the areas of many thin rectangles sitting underneath a graph."

6. What does the ratio of change in output to change in input represent, as the change in input nears zero?
   - ✅ It represents the instantaneous rate of change of a function.
   - ▫️ Representing a statistical likelihood of outcome based on inputs.
   - ▫️ Representing average values across a large data range.
   - ▫️ Showing data trends assuming precise, constant variable inputs.
   - _Idea:_ The derivative of a function at a point approximates the instantaneous rate of change.
   - _Why:_ The derivative measures how much the output of a function changes for extremely small changes in the input.
   - _Quote:_ "A change to the output of a, this little da, is about equal to x2, where x is whatever input you started at..."

## Inside the Mind of a Master Procrastinator | Tim Urban | TED

https://www.youtube.com/watch?v=arj7oStGLkU

**Summary:** The video explains the neurological reasons behind procrastination, differentiating between types and their emotional consequences.  
**Topics:** Psychology, Habits

1. What was the speaker's initial belief about the neurological differences between procrastinators and those who don't procrastinate?
   - ▫️ Procrastination is solely a psychological condition.
   - ✅ Procrastinators' brains might be structurally different.
   - ▫️ Procrastination stems from a lack of intelligence.
   - ▫️ Procrastinators have stronger willpower compared to others.
   - _Idea:_ Procrastinators may have different brain structures than non-procrastinators.
   - _Why:_ The quote directly states the speaker had a hypothesis regarding neurological differences between procrastinators and others.
   - _Quote:_ "Now, I had a hypothesis that the brains of procrastinators were actually different than the brains of other people."

2. How does the Instant Gratification Monkey typically influence a procrastinator's actions when a productive task is considered?
   - ▫️ The Monkey disregards ethical concerns when present.
   - ▫️ The Monkey avoids any activity without immediate reward.
   - ✅ The Monkey overrides decisions for productive actions.
   - ▫️ The Monkey always supports long-term goals effectively.
   - _Idea:_ The Instant Gratification Monkey interferes with rational decision-making.
   - _Why:_ The quote describes the Monkey as overriding the rational decision-maker's plans for productivity.
   - _Quote:_ "The Rational Decision-Maker will make the rational decision to do something productive, but the Monkey doesn't like that plan, so he actually takes the wheel."

3. What is a significant distinction of long-term procrastination compared to deadline-driven procrastination?
   - ▫️ Long-term procrastination only affects career success.
   - ▫️ Long-term procrastination requires strict time management.
   - ▫️ Long-term procrastination has no noticeable consequences.
   - ✅ Long-term procrastination affects life beyond deadlines.
   - _Idea:_ Long-term procrastination has far-reaching negative consequences.
   - _Why:_ The quote highlights that long-term procrastination's impact isn't limited to specific tasks or deadlines.
   - _Quote:_ "the effects of procrastination, they're not contained; they just extend outward forever."

4. Under what circumstance does the Panic Monster typically become active?
   - ▫️ The Panic Monster manifests during periods of high confidence.
   - ▫️ The Panic Monster intervenes at random times.
   - ✅ The Panic Monster activates near deadlines.
   - ▫️ The Panic Monster comes alive with increased free time.
   - _Idea:_ The Panic Monster emerges primarily when deadlines approach.
   - _Why:_ The quote clarifies that the Panic Monster is dormant but activated by impending deadlines.
   - _Quote:_ "The Panic Monster is dormant most of the time, but he suddenly wakes up anytime a deadline gets too close."

5. How does long-term procrastination manifest emotionally?
   - ▫️ Long-term procrastination leads to increased social engagement.
   - ▫️ Long-term procrastination enhances a feeling of purpose.
   - ✅ It causes feelings of detachment from one's own life.
   - ▫️ Long-term procrastination increases empathy towards others.
   - _Idea:_ Long-term procrastination can lead to feelings of detachment from one's own life.
   - _Why:_ The quote articulates how long-term procrastination can lead to a sense of being disconnected from one's own life's journey.
   - _Quote:_ "And I thought, that's why those people are emailing, and that's why they're in such a bad place. It's not that they're cramming for some project; it's that long-term procrastination has made them feel like a spectator, at times, in their own lives."

## Vectors | Chapter 1, Essence of linear algebra

https://www.youtube.com/watch?v=fNk_zzaMoSs

**Summary:** This video introduces vectors as fundamental building blocks in linear algebra, conceived as ordered lists of numbers, visualized as arrows.  
**Topics:** Linear Algebra, Mathematics

1. What role do vectors play in the structure of linear algebra?
   - ▫️ Vectors are unrelated to mathematical concepts.
   - ▫️ Vectors are just complex numbers.
   - ✅ Vectors are the fundamental building block.
   - ▫️ Vectors are a minor component of data analysis.
   - _Idea:_ Vectors are the basic unit for understanding linear algebra.
   - _Why:_ The video explicitly states that vectors are the foundational element of linear algebra.
   - _Quote:_ "The fundamental, root-of-it-all building block for linear algebra is the vector."

2. According to the computer science viewpoint, what does a vector consist of?
   - ✅ Vectors consist of ordered lists of numbers.
   - ▫️ Vectors are only defined by their length.
   - ▫️ Vectors are purely geometric shapes.
   - ▫️ Vectors are always unordered lists.
   - _Idea:_ Vectors can be represented as lists of numbers, where the order matters.
   - _Why:_ The video defines the computer science perspective as vectors being ordered lists.
   - _Quote:_ "The computer science perspective is that vectors are ordered lists of numbers."

3. When approaching vector concepts, what’s the initial mental image to consider?
   - ▫️ Focus solely on unit vectors.
   - ✅ Think of a vector as an arrow.
   - ▫️ Prioritize algebraic manipulation over geometric intuition.
   - ▫️ Consider vectors only as lists of numbers.
   - _Idea:_ Vectors should first be visualized as arrows in space.
   - _Why:_ The speaker recommends initially visualizing vectors as arrows, even before considering their numerical representation.
   - _Quote:_ "Whenever I introduce a new topic involving vectors, I want you to first think about an arrow."

### Fresh review questions

- **box 0 · mcq** According to one perspective, what defines a vector?
   - ▫️ The specific order of its elements.
   - ▫️ The function it represents.
   - ✅ Its length and direction.
   - ▫️ The type of numbers it contains.

- **box 2 · short** What is a vector, according to the computer science viewpoint?
   - _Model answer:_ Ordered list of numbers; length defines dimension.

- **box 3 · explain** Why is understanding the concept of a vector important for tackling problems in linear algebra?
   - _Model answer:_ Vectors provide a fundamental building block for linear algebra, offering a standardized way to represent and manipulate quantities. They enable a consistent approach to problems across different fields, from physics to computer science.

- **box 4 · apply** A new dataset contains information about employee performance, including their years of experience and their sales figures. How could this data be represented using a concept from linear algebra?
   - ▫️ As a matrix showing all employees.
   - ▫️ As a graph visualizing performance trends.
   - ✅ As a 2-dimensional vector.
   - ▫️ As a list of individual experience values.

- **box 0 · mcq** In what way is a vector defined according to computer science?
   - ▫️ Vectors describe the color of an object.
   - ✅ A vector is an ordered list of numbers.
   - ▫️ A vector represents a direction and magnitude.
   - ▫️ A vector is a set of numerical values.

- **box 2 · short** In analytics, what could a two-dimensional vector represent?
   - _Model answer:_ House features (square footage, price) with ordered numerical values.

- **box 3 · explain** Why is the order of numbers in a vector important?
   - _Model answer:_ The order of numbers in a vector signifies a specific relationship between the elements. Changing the order represents a different entity, even if the underlying values remain the same, because the vector encodes distinct meanings based on its arrangement.

- **box 4 · apply** A weather station records daily temperatures and precipitation. To analyze the relationship between these two factors, they could represent each day as a single numerical value. Which data structure best represents a day's weather conditions in this scenario, according to computer science principles?
   - ▫️ single numerical value
   - ▫️ random set of numbers
   - ▫️ collection of categories
   - ✅ ordered list of numbers

### Grader

| Answer kind | Verdict | Answer | Feedback |
|---|---|---|---|
| correct | correct | ordered list of numbers; length defines dimension |  |
| partly | partly | Ordered list of |  |
| wrong | incorrect | Vectors are unrelated to mathematical concepts. |  |
| offtopic | incorrect | Vectors should first be visualized as arrows in space. |  |
| correct | correct | house features (square footage, price) with ordered numerical values |  |
| partly | partly | House features (square footage, |  |
| wrong | incorrect | Vectors are only defined by their length. |  |
| offtopic | incorrect | Vectors should first be visualized as arrows in space. |  |

### Feynman

Explained ideas 1, 3. Nano: covered 2, partly 1. Follow-up: How might the order of numbers in a vector change its meaning?

## Intro to Psychology: Crash Course Psychology #1

https://www.youtube.com/watch?v=vo4pMVb0R6M

**Summary:** Psychology explores the complexities of the mind using diverse approaches to understand behavior.  
**Topics:** Psychology, Behavior

1. What makes understanding the human mind so challenging?
   - ▫️ Limited scientific understanding of the brain's processes.
   - ▫️ The brain's complexity exceeds current technological capabilities.
   - ✅ The complexity of the mind makes it difficult to fully comprehend.
   - ▫️ The subject is inherently subjective and elusive.
   - _Idea:_ The human mind is incredibly complex and not fully understood.
   - _Why:_ The quote directly states that the human mind is the most complicated thing known to humans, implying difficulty in understanding it completely.
   - _Quote:_ "your mind is the most complicated piece of the universe that humans currently know about."

2. What is a defining characteristic of the field of psychology?
   - ▫️ It is a completely unified and consistent discipline.
   - ▫️ It strictly follows one particular school of thought.
   - ▫️ It avoids incorporating diverse perspectives.
   - ✅ It uses many different approaches to study the mind.
   - _Idea:_ Psychology incorporates many different approaches to studying the human mind.
   - _Why:_ The quote explicitly describes psychology as a melting pot, indicating a blend of diverse approaches.
   - _Quote:_ "Psychology is just a big old integrated melting pot."

3. What method did Freud use to explore unconscious thoughts?
   - ▫️ He emphasized systematic observation of behavior patterns.
   - ✅ Freud used free association to uncover unconscious thoughts.
   - ▫️ He focused solely on rational thought without exploration.
   - ▫️ He employed mathematical analysis of conscious mental processes.
   - _Idea:_ Free association was a key technique in Freud's psychoanalysis.
   - _Why:_ The quote directly mentions free association as a method encouraged by Freud to access the unconscious.
   - _Quote:_ "Freud encouraged his patients to talk freely about whatever came to mind, to free associate."

4. Which influential theory emphasizes the adaptive function of behavior?
   - ▫️ Psychoanalysis focuses on repressed traumatic memories.
   - ▫️ Behaviorism focuses on observable responses.
   - ✅ Functionalism emphasizes behavior's adaptive purpose.
   - ▫️ Structuralism emphasizes the internal structure of the mind.
   - _Idea:_ Functionalism focuses on the purpose of behavior in relation to survival.
   - _Why:_ The quote connects functionalism directly to Charles Darwin's theories of evolution, highlighting its focus on adaptive behavior.
   - _Quote:_ "'functionalism', was based on Charles Darwin's idea that adaptive behaviors are conserved throughout the evolutionary process."

### Fresh review questions

- **box 0 · mcq** What is currently considered the most complex entity known to humans?
   - ▫️ The Earth's atmosphere
   - ▫️ The observable universe
   - ✅ Your own mind.
   - ▫️ The human body system

- **box 2 · short** What is the significance of the word 'psychology'?
   - _Model answer:_ Latin for "study of the soul"; evolved to science.

- **box 3 · explain** Why is the human mind considered the most complicated thing we know of in the universe?
   - _Model answer:_ The human mind is incredibly complex because its governing rules are mysterious and currently elusive, and our brains may not be complex enough yet to fully understand themselves.

- **box 4 · apply** A company is struggling with low employee morale and productivity. They've tried various incentives, but nothing seems to stick. Given the complexity of human minds, what is the most likely explanation for this persistent issue?
   - ▫️ Lack of clear communication.
   - ✅ Understanding the mind is complex.
   - ▫️ Insufficient resources.
   - ▫️ External economic factors.

- **box 0 · mcq** How is psychology best described?
   - ▫️ A field focused solely on childhood development.
   - ▫️ A field primarily reliant on dream analysis.
   - ▫️ A field with a single dominant school of thought.
   - ✅ A diverse field with many approaches to study the mind.

- **box 2 · short** Name one school of thought that emerged around Freud's time.
   - _Model answer:_ Structuralism, functionalism, and psychoanalysis were influential schools of thought.

- **box 3 · explain** Why is it accurate to describe psychology as an "integrated melting pot" of approaches?
   - _Model answer:_ Psychology encompasses a diverse range of schools of thought, methods, and disciplines, mirroring how different ideas and perspectives converge within a single field to explore the human mind.

- **box 4 · mcq (fallback)** What is a defining characteristic of the field of psychology?
   - ▫️ It is a completely unified and consistent discipline.
   - ▫️ It strictly follows one particular school of thought.
   - ▫️ It avoids incorporating diverse perspectives.
   - ✅ It uses many different approaches to study the mind.

### Grader

| Answer kind | Verdict | Answer | Feedback |
|---|---|---|---|
| correct | correct | latin for "study of the soul"; evolved to science |  |
| partly | partly | Latin for "study of |  |
| wrong | incorrect | Limited scientific understanding of the brain's processes. |  |
| offtopic | incorrect | Functionalism focuses on the purpose of behavior in relation to survival. |  |
| correct | correct | structuralism, functionalism, and psychoanalysis were influential schools of thought |  |
| partly | correct | Structuralism, functionalism, and psychoanalysis |  |
| wrong | incorrect | It is a completely unified and consistent discipline. |  |
| offtopic | correct | Functionalism focuses on the purpose of behavior in relation to survival. |  |

### Feynman

Explained ideas 1, 3. Nano: covered 1, 3, partly 2. Follow-up: Can you give an example of how functionalism might explain a specific human behavior?
