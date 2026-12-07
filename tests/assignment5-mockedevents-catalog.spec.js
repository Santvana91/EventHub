const { test, expect } = require('@playwright/test');

const mockEvents = [
    {
        id: 101,
        title: 'Hyderabad QA Automation Conference',
        description: 'A practical QA automation conference in Hyderabad.',
        category: 'Conference',
        city: 'Hyderabad',
        venue: 'HITEX Exhibition Centre',
        eventDate: '2026-09-18T09:30:00.000Z',
        price: '1500',
        totalSeats: 500,
        availableSeats: 120,
        imageUrl: 'https://images.unsplash.com/photo-1540575467063-178a50c2df87?w=800',
    },
    {
        id: 102,
        title: 'Delhi Cultural Festival',
        description: 'A cultural festival celebrating Delhi.',
        category: 'Festival',
        city: 'Delhi',
        venue: 'Jawaharlal Nehru Stadium',
        eventDate: '2026-10-20T17:00:00.000Z',
        price: '800',
        totalSeats: 1000,
        availableSeats: 250,
        imageUrl: 'https://images.unsplash.com/photo-1605810230434-7631ac76ec81?w=800',
    },
    {
        id: 103,
        title: 'Mumbai Live Music Concert',
        description: 'A live music concert in Mumbai.',
        category: 'Concert',
        city: 'Mumbai',
        venue: 'Jio World Garden',
        eventDate: '2026-11-12T19:00:00.000Z',
        price: '2000',
        totalSeats: 800,
        availableSeats: 90,
        imageUrl: 'https://images.unsplash.com/photo-1501281668745-f7f57925c3b4?w=800',
    },
    {
        id: 104,
        title: 'Bangalore Web Development Workshop',
        description: 'A web development workshop in Bangalore.',
        category: 'Workshop',
        city: 'Bangalore',
        venue: 'Bangalore International Centre',
        eventDate: '2026-12-05T10:00:00.000Z',
        price: '1200',
        totalSeats: 300,
        availableSeats: 60,
        imageUrl: 'https://images.unsplash.com/photo-1517245386807-bb43f82c33c4?w=800',
    },
];

test('Mocked events catalog and detail validation', async ({ page }) => {
    // 1. Authenticate through the EventHub UI.
    await page.goto('https://eventhub.rahulshettyacademy.com/login');
    await page.getByPlaceholder('you@email.com').fill('santvana2416@gmail.com');
    await page.getByLabel('Password').fill('Learning@123');
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page.getByText('Logout')).toBeVisible();

    // 2. Mock event list and detail API responses with deterministic data.
    await page.route('**/api/events**', async (route) => {
        const requestUrl = new URL(route.request().url());
        const detailMatch = requestUrl.pathname.match(/\/api\/events\/(\d+)$/);

        if (detailMatch) {
            const event = mockEvents.find(
                item => item.id === Number(detailMatch[1])
            );
            await route.fulfill({
                status: event ? 200 : 404,
                contentType: 'application/json',
                body: JSON.stringify({
                    success: Boolean(event),
                    data: event,
                }),
            });
            return;
        }

        if (requestUrl.pathname === '/api/events') {
            const search = (requestUrl.searchParams.get('search') || '')
                .toLowerCase();
            const category = requestUrl.searchParams.get('category') || '';
            const city = requestUrl.searchParams.get('city') || '';
            const filteredEvents = mockEvents.filter(mockEvent => {
                const matchesSearch =
                    !search ||
                    `${mockEvent.title} ${mockEvent.venue} ${mockEvent.city}`
                        .toLowerCase()
                        .includes(search);
                const matchesCategory =
                    !category || mockEvent.category === category;
                const matchesCity =
                    !city || mockEvent.city === city;
                return matchesSearch && matchesCategory && matchesCity;
            });

            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                    success: true,
                    data: filteredEvents,
                    pagination: {
                        total: filteredEvents.length,
                        page: 1,
                        limit: 12,
                        totalPages: 1,
                    },
                }),
            });
            return;
        }

        await route.continue();
    });

    // 3. Open the events catalog and verify every mocked event card.
    await page.goto('https://eventhub.rahulshettyacademy.com/events');
    await expect(
        page.getByRole('heading', { name: 'Upcoming Events' })
    ).toBeVisible();

    const eventCards = page.getByTestId('event-card');
    await expect(eventCards).toHaveCount(mockEvents.length);

    for (const mockEvent of mockEvents) {
        await expect(
            page.getByText(mockEvent.title, { exact: true }).first()
        ).toBeVisible();

        const card = eventCards.filter({ hasText: mockEvent.title });
        await expect(card).toHaveCount(1);
        await expect(card).toContainText(
            `$${Number(mockEvent.price).toLocaleString('en-US')}`
        );
        await expect(card).toContainText(
            `${mockEvent.availableSeats} seats`
        );

        await expect(
            card.getByRole('link', {
                name: 'Book Now',
            })
        ).toHaveAttribute(
            'href',
            new RegExp(`/events/${mockEvent.id}$`)
        );
    }

    await expect(
        page.getByText('World Tech Summit', { exact: true })
    ).toHaveCount(0);

    // 4. Apply search and filter values and verify the filtered catalog result.
    await page.getByPlaceholder('Search events, venues…').fill('Hyderabad');
    await page.locator('select').nth(0).selectOption('Conference');
    await page.locator('select').nth(1).selectOption('Hyderabad');
    await expect.poll(() => eventCards.count()).toBe(1);

    await expect(eventCards).toHaveCount(1);
    await expect(
        eventCards.filter({ hasText: mockEvents[0].title })
    ).toHaveCount(1);
    await expect(
        page.getByText('World Tech Summit', { exact: true })
    ).toHaveCount(0);

    // 5. Open the filtered event detail page through its Book Now link.
    const filteredCard = eventCards.filter({ hasText: mockEvents[0].title });
    const detailLink = filteredCard.getByRole('link', { name: 'Book Now' });
    await expect(detailLink).toHaveAttribute(
        'href',
        `/events/${mockEvents[0].id}`
    );

    await detailLink.click();
    await expect(page).toHaveURL(
        new RegExp(`/events/${mockEvents[0].id}$`)
    );
    await expect(
        page.getByRole('heading', {
            name: mockEvents[0].title,
            exact: true,
        }).first()
    ).toBeVisible();

    const detailText = await page.locator('body').innerText();
    expect(detailText).toContain(mockEvents[0].title);
    expect(detailText).toContain(
        `$${Number(mockEvents[0].price).toLocaleString('en-US')}`
    );
    expect(detailText).toContain(
        `${mockEvents[0].availableSeats} / ${mockEvents[0].totalSeats} seats`
    );

    // 6. Verify quantity controls update the ticket count and total price.
    await expect(page.getByText('$1,500 × 1 ticket')).toBeVisible();
    await page.getByRole('button', { name: '+' }).click();

    await expect(page.getByText('$1,500 × 2 tickets')).toBeVisible();
    await expect(
        page.getByText('$3,000', { exact: true }).last()
    ).toBeVisible();
});
