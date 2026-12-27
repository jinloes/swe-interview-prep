package com.jinloes.system_design_plugin.web;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class RecoveryScheduleTest {
    private final RecoverySchedule schedule = new RecoverySchedule();

    @Test
    void checksImmediatelyAfterWakeEvenDuringThePause() {
        schedule.rebuilt(1_000);
        assertThat(schedule.due(2_000)).isFalse();

        schedule.awoke();

        assertThat(schedule.due(2_000)).isTrue();
        assertThat(schedule.woke()).isTrue();
    }

    @Test
    void pausesAfterARebuildSoAnUnfixablePageIsNotRebuiltInALoop() {
        schedule.awoke();
        schedule.rebuilt(1_000);

        assertThat(schedule.woke()).isFalse();
        assertThat(schedule.due(60_999)).isFalse();
        assertThat(schedule.due(61_000)).isTrue();
    }

    @Test
    void resumesSoonAfterTheDisplayChangesBecauseThatRebuildUsedTheOldDisplay() {
        schedule.awoke();
        schedule.rebuilt(3_000);

        schedule.displayChanged(5_000);

        assertThat(schedule.due(6_999)).isFalse();
        assertThat(schedule.due(7_000)).isTrue();
    }

    @Test
    void waitsForTheLastOfSeveralDisplayChanges() {
        schedule.awoke();
        schedule.displayChanged(1_000);
        schedule.displayChanged(2_500);

        assertThat(schedule.due(3_000)).isFalse();
        assertThat(schedule.due(4_500)).isTrue();
        assertThat(schedule.woke()).isTrue();
    }
}
