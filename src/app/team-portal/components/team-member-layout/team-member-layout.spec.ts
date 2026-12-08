import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TeamMemberLayout } from './team-member-layout';

describe('TeamMemberLayout', () => {
  let component: TeamMemberLayout;
  let fixture: ComponentFixture<TeamMemberLayout>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TeamMemberLayout],
    }).compileComponents();

    fixture = TestBed.createComponent(TeamMemberLayout);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
